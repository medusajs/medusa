import { spawn } from "child_process"
import { existsSync, readFileSync, rmSync } from "fs"
import net from "net"
import { tmpdir } from "os"
import path from "path"

const READY_TIMEOUT_MS = 120_000
const STOP_TIMEOUT_MS = 15_000
const POLL_MS = 100

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A port nothing listens on, from the OS
function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })
}

async function answers(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(2000),
    })
    return response.status === 200
  } catch {
    return false
  }
}

/**
 * Starts the bundled server with the CPU profiler on, waits until it answers
 * on /health, stops it with SIGTERM (it shuts down and exits, which writes the
 * profile) and returns the profile and the time it took to be ready.
 *
 * The server runs for real, against the configured database. The project's
 * `.env` is already in the environment: the CLI loads it before any command.
 */
async function profileBoot({
  outDir,
  preload,
  port,
}: {
  outDir: string
  preload: string
  port: number
}) {
  const profileFile = path.join(
    tmpdir(),
    `medusa-boot-${process.pid}-${Date.now()}.cpuprofile`
  )
  const startedAt = performance.now()
  const child = spawn(
    process.execPath,
    ["--require", preload, "medusa-bundle.js", "start"],
    {
      cwd: outDir,
      env: {
        ...process.env,
        PORT: String(port),
        MEDUSA_BUNDLE_BOOT_PROFILE: profileFile,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
  const output: string[] = []
  const collect = (chunk: Buffer) =>
    output.push(...chunk.toString().split("\n"))
  child.stdout.on("data", collect)
  child.stderr.on("data", collect)
  const exited = new Promise<number | null>((resolve) =>
    child.once("exit", (code) => resolve(code))
  )
  let exitCode: number | null | undefined
  void exited.then((code) => (exitCode = code))
  child.once("error", (error) => output.push(error.message))

  try {
    let readyMs: number | undefined
    while (readyMs === undefined) {
      if (exitCode !== undefined) {
        throw new Error(
          `The server exited with code ${exitCode} before it was ready. Its last output:\n${output
            .filter(Boolean)
            .slice(-30)
            .join("\n")}`
        )
      }
      if (performance.now() - startedAt > READY_TIMEOUT_MS) {
        throw new Error(
          `The server was not ready on port ${port} after ${READY_TIMEOUT_MS / 1000} s. Its last output:\n${output
            .filter(Boolean)
            .slice(-30)
            .join("\n")}`
        )
      }
      if (await answers(port)) {
        readyMs = performance.now() - startedAt
      } else {
        await sleep(POLL_MS)
      }
    }

    child.kill("SIGTERM")
    const stopped = await Promise.race([exited, sleep(STOP_TIMEOUT_MS)])
    if (stopped === undefined && exitCode === undefined) {
      child.kill("SIGKILL")
      await exited
    }
    if (!existsSync(profileFile)) {
      throw new Error(
        "The server stopped without writing a profile. It has to exit on SIGTERM for the profile to be written."
      )
    }
    return { profile: JSON.parse(readFileSync(profileFile, "utf8")), readyMs }
  } finally {
    if (exitCode === undefined) {
      child.kill("SIGKILL")
    }
    rmSync(profileFile, { force: true })
  }
}

/**
 * Prints what a bundled build contains, from the analysis `medusa build
 * --bundle` wrote next to the bundle. It never loads the app's configuration
 * or container, so it needs no environment.
 */
export default async function bundleAnalyze({
  directory,
  name,
  json,
  limit,
  boot,
  port,
}: {
  directory: string
  /** A package name or part of a file's key to explain, instead of the summary */
  name?: string
  json?: boolean
  limit?: number
  /** Start the server and profile its boot, instead of reading the analysis alone */
  boot?: boolean
  port?: number
}) {
  const {
    explainBundle,
    formatExplanation,
    formatSummary,
    readBundleAnalysis,
    summarizeBundle,
    summarizeBoot,
    formatBoot,
    BOOT_PROFILE_PRELOAD,
  } = await import("@medusajs/bundler")

  try {
    const outDir = path.join(directory, ".medusa", "server")
    const analysis = readBundleAnalysis(outDir)
    if (boot) {
      if (name) {
        throw new Error(
          "--boot profiles the whole boot and does not take a package or file name."
        )
      }
      if (!analysis.positions) {
        throw new Error(
          'The analysis has no positions, so a boot profile cannot be matched to modules. Build the app again with "medusa build --bundle --analyze".'
        )
      }
      const { profile, readyMs } = await profileBoot({
        outDir,
        preload: BOOT_PROFILE_PRELOAD,
        port: port ?? (await findFreePort()),
      })
      const summary = summarizeBoot(analysis, profile, {
        mainFile: path.join(outDir, "medusa-bundle.main.js"),
        limit: limit ?? 20,
      })
      console.log(
        json
          ? JSON.stringify({ readyMs, ...summary }, null, 2)
          : formatBoot(summary, { readyMs })
      )
      return
    }
    const output = name
      ? explainBundle(analysis, name)
      : summarizeBundle(analysis, { limit: limit ?? 20 })
    console.log(
      json
        ? JSON.stringify(output, null, 2)
        : name
          ? formatExplanation(output as ReturnType<typeof explainBundle>)
          : formatSummary(output as ReturnType<typeof summarizeBundle>)
    )
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
