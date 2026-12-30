import { execFileSync, spawnSync } from "child_process"
import { mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { BUNDLE_FILE_NAME, BUNDLE_MARKER } from "../constants"
import { LAUNCHER } from "../runtime/launcher"
import { RUNTIME_MISSING_MODULE_HINT } from "../runtime/missing-module-hint"

/**
 * Writes the launcher next to a stand-in for the bundle that prints the
 * command the launcher parsed.
 */
function createBundleDir() {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-bundle-")))
  writeFileSync(path.join(dir, BUNDLE_FILE_NAME), LAUNCHER)
  writeFileSync(
    path.join(dir, "medusa-bundle.main.js"),
    `var command = globalThis.__MEDUSA_BUNDLE_COMMAND__;
process.stdout.write(JSON.stringify({ command: command, keys: Object.keys(command.args), launcher: globalThis.__MEDUSA_BUNDLE_LAUNCHER__ }))`
  )
  return dir
}

function launch(dir: string, args: string[]) {
  const output = execFileSync(process.execPath, [
    path.join(dir, BUNDLE_FILE_NAME),
    ...args,
  ])
  return JSON.parse(output.toString())
}

describe("bundle launcher", () => {
  let dir: string

  beforeAll(() => {
    dir = createBundleDir()
  })

  it("starts with the marker that identifies a bundle", () => {
    expect(LAUNCHER.startsWith(BUNDLE_MARKER + "\n")).toBe(true)
  })

  it("runs start by default", () => {
    expect(launch(dir, []).command).toEqual({ name: "start", args: {} })
  })

  it("parses start's options", () => {
    const result = launch(dir, [
      "start",
      "-p",
      "8000",
      "--host=0.0.0.0",
      "--cluster",
    ])
    expect(result.command).toEqual({
      name: "start",
      args: { port: "8000", host: "0.0.0.0" },
    })
    // `--cluster` without a value is passed on as such
    expect(result.keys).toContain("cluster")
    expect(launch(dir, ["--cluster", "4"]).command).toEqual({
      name: "start",
      args: { cluster: "4" },
    })
  })

  it("parses db:migrate's options", () => {
    expect(
      launch(dir, [
        "db:migrate",
        "--execute-all-links",
        "--skip-scripts=false",
        "--concurrency",
        "4",
      ]).command
    ).toEqual({
      name: "db:migrate",
      args: { executeAllLinks: true, skipScripts: false, concurrency: 4 },
    })
  })

  it("supports the commands db:migrate runs in child processes", () => {
    expect(launch(dir, ["db:migrate:scripts"]).command).toEqual({
      name: "db:migrate:scripts",
      args: {},
    })
    expect(
      launch(dir, ["db:migrate:search", "--execute-safe-search"]).command
    ).toEqual({
      name: "db:migrate:search",
      args: { executeSafeSearch: true },
    })
  })

  it("supports check, which takes no options", () => {
    expect(launch(dir, ["check"]).command).toEqual({ name: "check", args: {} })
  })

  it("exposes its own path, to run those child processes", () => {
    expect(launch(dir, []).launcher).toEqual(path.join(dir, BUNDLE_FILE_NAME))
  })

  it.each([
    [["develop"], "Unknown command 'develop'"],
    [["start", "--verbose"], "Unknown option '--verbose' for start"],
  ])("rejects %j", (args, message) => {
    const result = spawnSync(process.execPath, [
      path.join(dir, BUNDLE_FILE_NAME),
      ...args,
    ])
    expect(result.status).toBe(1)
    expect(result.stderr.toString()).toContain(message)
  })

  it("prints only the error and stack without dumping the minified source line", () => {
    const crashDir = realpathSync(
      mkdtempSync(path.join(tmpdir(), "medusa-bundle-crash-"))
    )
    writeFileSync(path.join(crashDir, BUNDLE_FILE_NAME), LAUNCHER)
    const marker = "MINIFIED_SOURCE_LINE_SHOULD_NOT_APPEAR"
    writeFileSync(
      path.join(crashDir, "medusa-bundle.main.js"),
      `var x="${marker}";function boom(){throw new Error("startup failed");}boom();`
    )
    const result = spawnSync(process.execPath, [
      path.join(crashDir, BUNDLE_FILE_NAME),
    ])
    expect(result.status).toBe(1)
    const stderr = result.stderr.toString()
    expect(stderr).toContain("Error: startup failed")
    expect(stderr).not.toContain(marker)
  })
})

/** Evaluates the object literal assigned to `name` in a source text */
function extractTable(source: string, name: string) {
  const match = source.match(
    new RegExp(`(?:var|const) ${name} = (\\{[\\s\\S]*?\\n?\\})\\s*;?\\s*\\n`)
  )
  if (!match) {
    throw new Error(`Could not find ${name} in the source`)
  }
  return new Function(`return (${match[1]})`)() as Record<string, any>
}

describe("launcher and CLI flag tables", () => {
  it("list the same flags for each command", () => {
    const cliFlags = require("../../../../cli/medusa-cli/bundle-flags")
    const launcherFlags = extractTable(LAUNCHER, "FLAGS")
    // Only run through the bundle's launcher, never handed over by the CLI
    delete launcherFlags.check

    expect(Object.keys(launcherFlags).sort()).toEqual(
      Object.keys(cliFlags).sort()
    )
    for (const command of Object.keys(cliFlags)) {
      expect(Object.keys(launcherFlags[command]).sort()).toEqual(
        [...cliFlags[command]].sort()
      )
    }
  })
})

describe("missing module hint", () => {
  const addHint = new Function(
    "require",
    `${RUNTIME_MISSING_MODULE_HINT}; return __medusaAddMissingModuleHint`
  )(require) as (error: any, request: string) => void

  const notFound = (request: string) => {
    const error: any = new Error(`Cannot find module '${request}'`)
    error.code = "MODULE_NOT_FOUND"
    return error
  }

  it("appends a line, keeping the code and the first line", () => {
    const error = notFound("some-optional-package")
    const stackBefore = error.stack
    addHint(error, "some-optional-package")

    expect(error.code).toBe("MODULE_NOT_FOUND")
    const [first, hint, ...rest] = error.message.split("\n")
    expect(first).toBe("Cannot find module 'some-optional-package'")
    expect(rest).toEqual([])
    expect(hint).toContain("medusa build --bundle")
    expect(hint).toContain("'some-optional-package' is not in the bundle")
    expect(hint).toContain("not found on disk")
    expect(hint).toContain("enable them in the configuration the build sees")
    expect(error.stack).toContain(hint)
    expect(stackBefore).not.toContain(hint)
  })

  it.each([false, true])(
    "shows the hint once in the stack of Node's error (stack read before: %s)",
    (readBefore) => {
      // Plain Node: Jest's require throws errors of its own
      const stack = execFileSync(process.execPath, [
        "-e",
        `${RUNTIME_MISSING_MODULE_HINT}
        let error
        try { require("some-missing-package") } catch (e) { error = e }
        if (${readBefore}) error.stack
        __medusaAddMissingModuleHint(error, "some-missing-package")
        process.stdout.write(error.stack)`,
      ]).toString()

      expect(stack.match(/medusa build --bundle/g)).toHaveLength(1)
    }
  )

  it("adds the hint only once", () => {
    const error = notFound("some-optional-package")
    addHint(error, "some-optional-package")
    const message = error.message
    addHint(error, "some-optional-package")
    expect(error.message).toBe(message)
  })

  it("leaves other errors and builtins alone", () => {
    const other: any = new Error("boom")
    addHint(other, "x")
    expect(other.message).toBe("boom")

    const builtin = notFound("fs")
    addHint(builtin, "fs")
    expect(builtin.message).toBe("Cannot find module 'fs'")
  })
})
