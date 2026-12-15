import { execFile } from "child_process"
import { mkdtemp, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import { join } from "path"
import { getMedusaOidcToken } from "../index"

jest.mock("child_process", () => ({ execFile: jest.fn() }))
const execFileMock = execFile as unknown as jest.Mock

const now = () => Math.floor(Date.now() / 1000)
// One exp for the whole run, so a token built twice compares equal across a second boundary
const validExp = now() + 3600
const token = (name: string, exp = validExp) =>
  [
    "header",
    Buffer.from(JSON.stringify({ exp, name })).toString("base64url"),
    "sig",
  ].join(".")

type CliResult = {
  error?: NodeJS.ErrnoException
  stdout?: string
  stderr?: string
}
const cliAnswers = (result: CliResult) =>
  execFileMock.mockImplementation((_file, _args, _options, callback) => {
    setImmediate(() =>
      callback(result.error ?? null, result.stdout ?? "", result.stderr ?? "")
    )
  })

describe("getMedusaOidcToken", () => {
  let dir: string
  let tokenFile: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "medusa-oidc-"))
    tokenFile = join(dir, "oidc-token")
    delete process.env.MEDUSA_OIDC_TOKEN
    delete process.env.MEDUSA_OIDC_TOKEN_FILE
    execFileMock.mockReset()
  })

  afterEach(async () => {
    delete process.env.MEDUSA_OIDC_TOKEN
    delete process.env.MEDUSA_OIDC_TOKEN_FILE
    await rm(dir, { recursive: true, force: true })
  })

  describe("in Medusa Cloud", () => {
    beforeEach(() => {
      process.env.MEDUSA_OIDC_TOKEN_FILE = tokenFile
    })

    it("reads the token file on every call, since Medusa Cloud replaces it", async () => {
      await writeFile(tokenFile, `${token("first")}\n`)
      await expect(getMedusaOidcToken()).resolves.toBe(token("first"))

      await writeFile(tokenFile, token("second"))
      await expect(getMedusaOidcToken()).resolves.toBe(token("second"))
      expect(execFileMock).not.toHaveBeenCalled()
    })

    it("prefers the file to MEDUSA_OIDC_TOKEN", async () => {
      await writeFile(tokenFile, token("file"))
      process.env.MEDUSA_OIDC_TOKEN = token("env")

      await expect(getMedusaOidcToken()).resolves.toBe(token("file"))
    })

    it("refuses a missing or empty file, or an expired token, without asking the CLI", async () => {
      await expect(getMedusaOidcToken()).rejects.toThrow(
        `Can't read the Medusa OIDC token file ${tokenFile}`
      )

      await writeFile(tokenFile, "\n")
      await expect(getMedusaOidcToken()).rejects.toThrow(
        `The Medusa OIDC token file is empty: ${tokenFile}`
      )

      await writeFile(tokenFile, token("old", now() - 60))
      await expect(getMedusaOidcToken()).rejects.toThrow(
        `The Medusa OIDC token in ${tokenFile} expired at`
      )
      expect(execFileMock).not.toHaveBeenCalled()
    })
  })

  describe("locally", () => {
    it("returns MEDUSA_OIDC_TOKEN while it's valid", async () => {
      process.env.MEDUSA_OIDC_TOKEN = token("env")

      await expect(getMedusaOidcToken()).resolves.toBe(token("env"))
      expect(execFileMock).not.toHaveBeenCalled()
    })

    it("gets a new token from the CLI once MEDUSA_OIDC_TOKEN has expired, and keeps it", async () => {
      process.env.MEDUSA_OIDC_TOKEN = token("old", now() + 10)
      cliAnswers({ stdout: JSON.stringify({ token: token("new") }) })

      await expect(getMedusaOidcToken()).resolves.toBe(token("new"))
      await expect(getMedusaOidcToken()).resolves.toBe(token("new"))

      expect(execFileMock).toHaveBeenCalledTimes(1)
      expect(execFileMock.mock.calls[0].slice(0, 2)).toEqual([
        "mcloud",
        ["agent-env", "token", "--json"],
      ])
      expect(process.env.MEDUSA_OIDC_TOKEN).toBe(token("new"))
    })

    it("asks the CLI once for calls made at the same time", async () => {
      cliAnswers({ stdout: JSON.stringify({ token: token("new") }) })

      const tokens = await Promise.all([
        getMedusaOidcToken(),
        getMedusaOidcToken(),
        getMedusaOidcToken(),
      ])

      expect(new Set(tokens)).toEqual(new Set([token("new")]))
      expect(execFileMock).toHaveBeenCalledTimes(1)
    })

    it("says to install the CLI when it isn't there", async () => {
      cliAnswers({
        error: Object.assign(new Error("spawn mcloud ENOENT"), {
          code: "ENOENT",
        }),
      })

      await expect(getMedusaOidcToken()).rejects.toThrow(
        "No Medusa OIDC token: set MEDUSA_OIDC_TOKEN, or log in, link this project and create its environment with the Medusa Cloud CLI. The Medusa Cloud CLI (mcloud) isn't installed."
      )
    })

    it("passes on why the CLI refused, which --json prints to stdout", async () => {
      cliAnswers({
        error: Object.assign(new Error("Command failed"), { code: "1" }),
        stdout: JSON.stringify({
          error: {
            message: "No .medusa/project.json here. Run `mcloud link` first.",
          },
        }),
      })

      await expect(getMedusaOidcToken()).rejects.toThrow(
        "`mcloud agent-env token` failed: No .medusa/project.json here. Run `mcloud link` first."
      )
    })

    it("passes on what the CLI wrote to stderr", async () => {
      cliAnswers({
        error: Object.assign(new Error("Command failed"), { code: "1" }),
        stderr: "Unexpected failure\n",
      })

      await expect(getMedusaOidcToken()).rejects.toThrow(
        "`mcloud agent-env token` failed: Unexpected failure"
      )
    })

    it("refuses what the CLI printed unless it's a valid token", async () => {
      for (const stdout of [
        "not json",
        JSON.stringify({}),
        JSON.stringify({ token: token("old", now() - 60) }),
      ]) {
        cliAnswers({ stdout })
        await expect(getMedusaOidcToken()).rejects.toThrow(
          "`mcloud agent-env token --json` didn't print a Medusa OIDC token that's still valid"
        )
      }
      expect(process.env.MEDUSA_OIDC_TOKEN).toBeUndefined()
    })
  })
})
