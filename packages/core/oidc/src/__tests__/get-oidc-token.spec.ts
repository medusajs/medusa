import { mkdtemp, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import { join } from "path"
import { clearOidcTokens, getOidcToken } from "../index"

const answer = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

const issued = (access_token: string, expires_in = 7200) =>
  answer(200, { access_token, expires_in })

const localToken = (exp: number) =>
  ["header", Buffer.from(JSON.stringify({ exp })).toString("base64url"), "sig"]
    .join(".")

const ENV_VARS = [
  "MEDUSA_OIDC_TOKEN",
  "MEDUSA_CLOUD_IDENTITY_TOKEN_FILE",
  "MEDUSA_CLOUD_API_URL",
]

describe("getOidcToken", () => {
  let dir: string
  let identityTokenFile: string
  let fetchMock: jest.SpyInstance

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "medusa-oidc-"))
    identityTokenFile = join(dir, "token")
    await writeFile(identityTokenFile, "identity-1\n")
    ENV_VARS.forEach((name) => delete process.env[name])
    process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE = identityTokenFile
    fetchMock = jest.spyOn(global, "fetch")
    clearOidcTokens()
  })

  afterEach(async () => {
    jest.useRealTimers()
    fetchMock.mockRestore()
    ENV_VARS.forEach((name) => delete process.env[name])
    await rm(dir, { recursive: true, force: true })
  })

  describe("in Medusa Cloud", () => {
    it("exchanges the identity token at Medusa Cloud's production API", async () => {
      fetchMock.mockResolvedValue(issued("oidc-1"))

      await expect(getOidcToken()).resolves.toBe("oidc-1")

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe("https://api.prod.medusajs.cloud/oidc/token")
      expect(init.headers).toEqual({
        "Content-Type": "application/x-www-form-urlencoded",
      })
      expect(Object.fromEntries(init.body)).toEqual({
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: "identity-1",
        subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      })
    })

    it("takes the API and the file from MEDUSA_CLOUD_API_URL or the options", async () => {
      const otherFile = join(dir, "other")
      await writeFile(otherFile, "identity-other")
      fetchMock
        .mockResolvedValueOnce(issued("a"))
        .mockResolvedValueOnce(issued("b"))
      process.env.MEDUSA_CLOUD_API_URL = "https://api.staging.example.com/"

      expect(await getOidcToken()).toBe("a")
      expect(
        await getOidcToken({
          apiUrl: "https://api.other.example.com",
          identityTokenFile: otherFile,
        })
      ).toBe("b")

      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        "https://api.staging.example.com/oidc/token",
        "https://api.other.example.com/oidc/token",
      ])
      expect(
        Object.fromEntries(fetchMock.mock.calls[1][1].body).subject_token
      ).toBe("identity-other")
    })

    it("prefers the identity token to MEDUSA_OIDC_TOKEN", async () => {
      process.env.MEDUSA_OIDC_TOKEN = localToken(Date.now() / 1000 + 3600)
      fetchMock.mockResolvedValue(issued("oidc-1"))

      await expect(getOidcToken()).resolves.toBe("oidc-1")
    })

    it("reuses a token until half its lifetime has passed, then reads the file again", async () => {
      jest.useFakeTimers({ now: 0, doNotFake: ["nextTick", "setImmediate"] })
      fetchMock
        .mockResolvedValueOnce(issued("a"))
        .mockResolvedValueOnce(issued("b"))

      expect(await getOidcToken()).toBe("a")
      jest.setSystemTime(3599 * 1000)
      expect(await getOidcToken()).toBe("a")

      await writeFile(identityTokenFile, "identity-2")
      jest.setSystemTime(3600 * 1000)
      expect(await getOidcToken()).toBe("b")
      expect(
        Object.fromEntries(fetchMock.mock.calls[1][1].body).subject_token
      ).toBe("identity-2")
    })

    it("keeps a still valid token when a refresh fails, and throws once it's about to expire", async () => {
      jest.useFakeTimers({ now: 0, doNotFake: ["nextTick", "setImmediate"] })
      fetchMock
        .mockResolvedValueOnce(issued("a"))
        .mockRejectedValue(new Error("network down"))

      expect(await getOidcToken()).toBe("a")
      jest.setSystemTime(7169 * 1000)
      expect(await getOidcToken()).toBe("a")

      jest.setSystemTime(7170 * 1000)
      await expect(getOidcToken()).rejects.toThrow("network down")
    })

    it("shares one exchange between calls made at the same time", async () => {
      fetchMock.mockResolvedValue(issued("oidc-1"))

      const tokens = await Promise.all([getOidcToken(), getOidcToken()])

      expect(tokens).toEqual(["oidc-1", "oidc-1"])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("throws Medusa Cloud's reason when it refuses, and tries again on the next call", async () => {
      fetchMock
        .mockResolvedValueOnce(
          answer(400, {
            error: "invalid_grant",
            error_description: "The subject token was not accepted",
          })
        )
        .mockResolvedValueOnce(issued("oidc-1"))

      await expect(getOidcToken()).rejects.toThrow(
        "Medusa Cloud refused to exchange the identity token (400): The subject token was not accepted"
      )
      await expect(getOidcToken()).resolves.toBe("oidc-1")
    })

    it("throws when the identity token file is empty", async () => {
      await writeFile(identityTokenFile, "\n")

      await expect(getOidcToken()).rejects.toThrow(
        `The identity token file ${identityTokenFile} is empty`
      )
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe("locally", () => {
    beforeEach(() => {
      delete process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE
    })

    it("returns MEDUSA_OIDC_TOKEN, or the token passed, as is", async () => {
      const token = localToken(Date.now() / 1000 + 3600)
      process.env.MEDUSA_OIDC_TOKEN = token
      const passed = localToken(Date.now() / 1000 + 60)

      await expect(getOidcToken()).resolves.toBe(token)
      await expect(getOidcToken({ token: passed })).resolves.toBe(passed)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("uses a token passed rather than the identity token Medusa Cloud sets", async () => {
      process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE = identityTokenFile
      const passed = localToken(Date.now() / 1000 + 60)

      await expect(getOidcToken({ token: passed })).resolves.toBe(passed)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("throws when the token has expired", async () => {
      process.env.MEDUSA_OIDC_TOKEN = localToken(0)

      await expect(getOidcToken()).rejects.toThrow(
        "The Medusa OIDC token expired at 1970-01-01T00:00:00.000Z. Get a new one with the Medusa Cloud CLI."
      )
    })

    it("throws without a token", async () => {
      await expect(getOidcToken()).rejects.toThrow(
        "No Medusa OIDC token: set MEDUSA_OIDC_TOKEN with the Medusa Cloud CLI"
      )
    })
  })
})
