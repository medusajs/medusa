import { mkdtemp, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import { join } from "path"
import { canGetOidcToken, clearOidcTokens, getOidcToken } from "../index"

const TOKEN_ENDPOINT = "https://cloud.example.com/oidc/org_1/token"
const AUDIENCE = "https://search.example.com"

const answer = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

describe("getOidcToken", () => {
  let dir: string
  let identityTokenFile: string
  let fetchMock: jest.SpyInstance

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "medusa-oidc-"))
    identityTokenFile = join(dir, "token")
    await writeFile(identityTokenFile, "identity-1\n")
    process.env.MEDUSA_CLOUD_OIDC_TOKEN_ENDPOINT = TOKEN_ENDPOINT
    process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE = identityTokenFile
    process.env.MEDUSA_CLOUD_ENVIRONMENT_ID = "env_1"
    fetchMock = jest.spyOn(global, "fetch")
    clearOidcTokens()
  })

  afterEach(async () => {
    jest.useRealTimers()
    fetchMock.mockRestore()
    delete process.env.MEDUSA_CLOUD_OIDC_TOKEN_ENDPOINT
    delete process.env.MEDUSA_CLOUD_IDENTITY_TOKEN_FILE
    delete process.env.MEDUSA_CLOUD_ENVIRONMENT_ID
    await rm(dir, { recursive: true, force: true })
  })

  it("exchanges the identity token for a token for the audience", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { access_token: "oidc-1", expires_in: 900 })
    )

    await expect(getOidcToken({ audience: AUDIENCE })).resolves.toBe("oidc-1")

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(TOKEN_ENDPOINT)
    expect(init.headers).toEqual({
      "Content-Type": "application/x-www-form-urlencoded",
    })
    expect(Object.fromEntries(init.body)).toEqual({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: "identity-1",
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      audience: AUDIENCE,
      environment_id: "env_1",
    })
  })

  it("reuses a token per audience until a minute before it expires", async () => {
    jest.useFakeTimers({ now: 0, doNotFake: ["nextTick", "setImmediate"] })
    fetchMock
      .mockResolvedValueOnce(answer(200, { access_token: "a", expires_in: 900 }))
      .mockResolvedValueOnce(answer(200, { access_token: "b", expires_in: 900 }))
      .mockResolvedValueOnce(answer(200, { access_token: "c", expires_in: 900 }))

    expect(await getOidcToken({ audience: AUDIENCE })).toBe("a")
    expect(await getOidcToken({ audience: "https://other.example.com" })).toBe(
      "b"
    )

    jest.setSystemTime(839 * 1000)
    expect(await getOidcToken({ audience: AUDIENCE })).toBe("a")

    await writeFile(identityTokenFile, "identity-2")
    jest.setSystemTime(840 * 1000)
    expect(await getOidcToken({ audience: AUDIENCE })).toBe("c")
    expect(
      Object.fromEntries(fetchMock.mock.calls[2][1].body).subject_token
    ).toBe("identity-2")
  })

  it("shares one exchange between calls made at the same time", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { access_token: "oidc-1", expires_in: 900 })
    )

    const tokens = await Promise.all([
      getOidcToken({ audience: AUDIENCE }),
      getOidcToken({ audience: AUDIENCE }),
    ])

    expect(tokens).toEqual(["oidc-1", "oidc-1"])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("throws Medusa Cloud's reason when it refuses, and tries again on the next call", async () => {
    fetchMock
      .mockResolvedValueOnce(
        answer(400, {
          error: "invalid_target",
          error_description: "audience is not allowed",
        })
      )
      .mockResolvedValueOnce(
        answer(200, { access_token: "oidc-1", expires_in: 900 })
      )

    await expect(getOidcToken({ audience: AUDIENCE })).rejects.toThrow(
      `Medusa Cloud refused a Medusa OIDC token for ${AUDIENCE} (400): audience is not allowed`
    )
    await expect(getOidcToken({ audience: AUDIENCE })).resolves.toBe("oidc-1")
  })

  it("throws without the settings Medusa Cloud gives an environment", async () => {
    delete process.env.MEDUSA_CLOUD_ENVIRONMENT_ID

    expect(canGetOidcToken()).toBe(false)
    await expect(getOidcToken({ audience: AUDIENCE })).rejects.toThrow(
      "MEDUSA_CLOUD_ENVIRONMENT_ID"
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("can get a token with the settings Medusa Cloud gives an environment", () => {
    expect(canGetOidcToken()).toBe(true)
  })
})
