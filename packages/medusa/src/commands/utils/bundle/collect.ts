import type { Collected } from "@medusajs/bundler"
import { fork } from "child_process"
import { rmSync } from "fs"
import { mkdtemp, readFile } from "fs/promises"
import os from "os"
import path from "path"

/**
 * The loaders the CLI registers before it runs an application (`ts-node` and
 * `tsconfig-paths`, see `cli.js` in `@medusajs/cli`), as `node` flags.
 *
 * `medusa start` loads the application with them, so an application can
 * depend on them at run time: a workspace package whose `main` is a
 * TypeScript file, or one compiled to ES module syntax without being declared
 * a module. The collection pass runs in a process of its own, where they have
 * to be registered again to load the same files.
 */
export function cliLoaders(directory: string = process.cwd()): {
  execArgv: string[]
  env: Record<string, string>
} {
  const execArgv: string[] = []
  const env: Record<string, string> = {}
  // From the project first, where the CLI finds them in most installs, then
  // from the packages that depend on them
  const paths = [directory]
  for (const name of ["@medusajs/cli", "@medusajs/framework"]) {
    try {
      paths.push(path.dirname(require.resolve(name)))
    } catch {
      // Not resolvable by name from here
    }
  }
  const resolve = (request: string) => {
    try {
      return require.resolve(request, { paths })
    } catch {
      return undefined
    }
  }

  const tsNode = resolve("ts-node/register")
  if (!tsNode) {
    return { execArgv, env }
  }
  // TypeScript 7 has no compiler API: ts-node uses the TypeScript 6 package
  try {
    const typescript = require(
      require.resolve("typescript", {
        paths: [directory],
      })
    )
    if (parseInt(typescript.version, 10) >= 7) {
      const compiler = require.resolve("@typescript/typescript6", {
        paths: [directory],
      })
      env.TS_NODE_COMPILER = compiler
    }
  } catch {
    // No usable compiler: the application loads without ts-node, as it does
    // when the CLI can't register it in production
    return { execArgv, env }
  }
  execArgv.push("-r", tsNode)

  const tsconfigPaths = resolve("tsconfig-paths/register")
  if (tsconfigPaths) {
    execArgv.push("-r", tsconfigPaths)
  }
  return { execArgv, env }
}

/**
 * Runs the collection pass in its own process, from the compiled output.
 */
export async function collectBuildManifest(outDir: string): Promise<Collected> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "medusa-collect-"))
  const outputFile = path.join(tmp, "collected.json")
  const loaders = cliLoaders()
  try {
    await new Promise<void>((resolve, reject) => {
      // The child's stdout is kept to report when it fails, and dropped when
      // it succeeds. stderr goes straight to ours.
      const stdout: Buffer[] = []
      const child = fork(
        path.join(__dirname, "collect-runner.js"),
        [outputFile],
        {
          cwd: outDir,
          execArgv: [...process.execArgv, ...loaders.execArgv],
          // Collect what production boots, whatever mode the build runs in
          env: { ...process.env, ...loaders.env, NODE_ENV: "production" },
          stdio: ["ignore", "pipe", "inherit", "ipc"],
        }
      )
      child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk))
      child.on("error", reject)
      child.on("exit", (code) => {
        if (code === 0) {
          return resolve()
        }
        const output = Buffer.concat(stdout).toString("utf8").trim()
        reject(
          new Error(
            `Collecting the build manifest failed (exit ${code})` +
              (output ? `\nOutput of the collection pass:\n${output}` : "")
          )
        )
      })
    })
    return JSON.parse(await readFile(outputFile, "utf8")) as Collected
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
