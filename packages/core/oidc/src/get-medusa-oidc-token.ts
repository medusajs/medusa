import { execFile } from "child_process"
import { readFile } from "fs/promises"

// Not handed out this close to expiring, so it doesn't expire on the way
const EXPIRY_MARGIN_MS = 30 * 1000
const CLI_TIMEOUT_MS = 30 * 1000

let cliToken: Promise<string> | undefined

/**
 * A Medusa OIDC token naming this environment, for every Medusa Cloud service
 * it has on. Call it before each request instead of keeping the token:
 *
 * 1. The file in `MEDUSA_OIDC_TOKEN_FILE`, read on every call. Medusa Cloud
 *    sets it and keeps the token in it fresh.
 * 2. Else `MEDUSA_OIDC_TOKEN`.
 * 3. Else, or once that token has expired, a new token from the Medusa Cloud
 *    CLI (`mcloud agent-env token --json`) for the environment
 *    `mcloud agent-env create` made for this project, kept in
 *    `MEDUSA_OIDC_TOKEN`.
 */
export async function getMedusaOidcToken(): Promise<string> {
  const file = process.env.MEDUSA_OIDC_TOKEN_FILE
  if (file) {
    return readTokenFile(file)
  }

  const token = process.env.MEDUSA_OIDC_TOKEN
  if (token && !isExpired(token)) {
    return token
  }

  cliToken ??= getTokenFromCli().finally(() => {
    cliToken = undefined
  })
  return cliToken
}

const readTokenFile = async (file: string) => {
  let token: string
  try {
    token = (await readFile(file, "utf8")).trim()
  } catch (error) {
    throw new Error(
      `Can't read the Medusa OIDC token file ${file}: ${(error as Error).message}`
    )
  }
  if (!token) {
    throw new Error(`The Medusa OIDC token file is empty: ${file}`)
  }
  if (isExpired(token)) {
    throw new Error(
      `The Medusa OIDC token in ${file} expired at ${new Date(expiresAt(token)).toISOString()}`
    )
  }
  return token
}

const getTokenFromCli = async () => {
  let stdout: string
  try {
    stdout = await runCli(["agent-env", "token", "--json"])
  } catch (error) {
    throw new Error(
      `No Medusa OIDC token: set MEDUSA_OIDC_TOKEN, or log in, link this project and create its environment with the Medusa Cloud CLI. ${describeCliError(error)}`
    )
  }

  let token: unknown
  try {
    token = JSON.parse(stdout).token
  } catch {
    token = undefined
  }
  if (typeof token !== "string" || !token || isExpired(token)) {
    throw new Error(
      "`mcloud agent-env token --json` didn't print a Medusa OIDC token that's still valid"
    )
  }
  process.env.MEDUSA_OIDC_TOKEN = token
  return token
}

const runCli = (args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(
      "mcloud",
      args,
      // npm installs a .cmd shim on Windows, which only a shell can run
      { timeout: CLI_TIMEOUT_MS, shell: process.platform === "win32" },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            Object.assign(error, {
              stdout: String(stdout),
              stderr: String(stderr).trim(),
            })
          )
        } else {
          resolve(String(stdout))
        }
      }
    )
  })

const describeCliError = (error: unknown) => {
  const { code, stdout, stderr, message } = error as {
    code?: unknown
    stdout?: string
    stderr?: string
    message?: string
  }
  if (code === "ENOENT") {
    return "The Medusa Cloud CLI (mcloud) isn't installed."
  }
  return `\`mcloud agent-env token\` failed: ${jsonErrorMessage(stdout) || stderr || message}`
}

// With --json, the CLI prints its error to stdout as { "error": { "message" } }
const jsonErrorMessage = (stdout?: string) => {
  try {
    const message = JSON.parse(stdout ?? "").error?.message
    return typeof message === "string" ? message : undefined
  } catch {
    return undefined
  }
}

const expiresAt = (token: string) => {
  let exp: unknown
  try {
    exp = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())
      .exp
  } catch {
    exp = undefined
  }
  if (typeof exp !== "number") {
    throw new Error("The Medusa OIDC token isn't a JWT with an expiry")
  }
  return exp * 1000
}

const isExpired = (token: string) =>
  expiresAt(token) - EXPIRY_MARGIN_MS <= Date.now()
