import { spawn } from "child_process"
import { EventEmitter } from "events"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs"
import os from "os"
import { watch } from "chokidar"
import path from "path"
import { Compiler } from "../compiler"

jest.mock("typescript", () => ({ version: "7.0.2" }))
jest.mock("child_process", () => ({ spawn: jest.fn() }))
jest.mock("chokidar", () => ({ watch: jest.fn() }))

const mockedSpawn = spawn as unknown as jest.Mock

const logger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as any

function mockTscRun(exitCode: number, stdout = "") {
  mockedSpawn.mockImplementationOnce(() => {
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter
    }
    child.stdout = new EventEmitter()
    process.nextTick(() => {
      child.stdout.emit("data", stdout)
      child.emit("close", exitCode)
    })
    return child
  })
}

describe("Compiler with TypeScript 7", () => {
  let projectRoot: string

  beforeEach(() => {
    jest.clearAllMocks()
    projectRoot = mkdtempSync(path.join(os.tmpdir(), "medusa-compiler-"))
  })

  afterEach(() => {
    rmSync(projectRoot, { recursive: true, force: true })
  })

  it("loads the tsconfig file with tsc --showConfig", async () => {
    mockTscRun(
      0,
      JSON.stringify({
        compilerOptions: { outDir: "./.medusa/server" },
        files: ["./medusa-config.ts", "./src/api/route.ts"],
      })
    )

    const tsConfig = await new Compiler(projectRoot, logger).loadTSConfigFile()

    expect(mockedSpawn).toHaveBeenCalledWith(
      process.execPath,
      [
        expect.stringMatching(/bin[\\/]tsc$/),
        "--showConfig",
        "-p",
        path.join(projectRoot, "tsconfig.json"),
      ],
      expect.objectContaining({ cwd: projectRoot })
    )
    expect(tsConfig).toEqual({
      options: { outDir: "./.medusa/server" },
      fileNames: [
        path.join(projectRoot, "medusa-config.ts"),
        path.join(projectRoot, "src/api/route.ts"),
      ],
      errors: [],
    })
  })

  it("returns undefined when tsc --showConfig fails", async () => {
    mockTscRun(1, "error TS5058")
    jest.spyOn(console, "error").mockImplementationOnce(() => {})

    const tsConfig = await new Compiler(projectRoot, logger).loadTSConfigFile()

    expect(tsConfig).toBeUndefined()
  })

  it("compiles the backend with tsc and a temporary tsconfig file", async () => {
    const buildConfigPath = path.join(
      projectRoot,
      ".medusa",
      "tsconfig.build.json"
    )
    let buildConfig: any
    mockedSpawn.mockImplementationOnce((...args) => {
      buildConfig = JSON.parse(readFileSync(buildConfigPath, "utf-8"))
      mockTscRun(0)
      return mockedSpawn(...args)
    })

    const succeeded = await new Compiler(projectRoot, logger).buildAppBackend({
      options: {},
      fileNames: [
        path.join(projectRoot, "medusa-config.ts"),
        path.join(projectRoot, "src/admin/widget.tsx"),
      ],
      errors: [],
    })

    expect(succeeded).toBe(true)
    expect(buildConfig).toEqual({
      extends: path.join(projectRoot, "tsconfig.json"),
      compilerOptions: {
        outDir: path.join(projectRoot, ".medusa/server"),
        rootDir: projectRoot,
        inlineSourceMap: true,
      },
      files: [path.join(projectRoot, "medusa-config.ts")],
      include: [],
    })
    expect(existsSync(buildConfigPath)).toBe(false)
  })

  it.each([
    [1, "Backend build completed without emitting any output"],
    [2, "Backend build completed with errors"],
  ])(
    "fails the backend build when tsc exits with %s",
    async (exitCode, message) => {
      mockTscRun(exitCode)

      const succeeded = await new Compiler(projectRoot, logger).buildAppBackend(
        { options: {}, fileNames: [], errors: [] }
      )

      expect(succeeded).toBe(false)
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(message))
    }
  )

  it("replaces the plugin build output with the transformed files", async () => {
    mockTscRun(0)
    const transformer = jest.fn(
      async (file: string) => `transformed:${path.relative(projectRoot, file)}`
    )

    const succeeded = await new Compiler(
      projectRoot,
      logger
    ).buildPluginBackend(
      {
        options: {},
        fileNames: [
          path.join(projectRoot, "src/models/item.ts"),
          path.join(projectRoot, "src/service.ts"),
          path.join(projectRoot, "src/types.d.ts"),
          path.join(projectRoot, "src/admin/widget.tsx"),
        ],
        errors: [],
      },
      transformer
    )

    expect(succeeded).toBe(true)
    expect(transformer).toHaveBeenCalledTimes(2)
    const dist = path.join(projectRoot, ".medusa/server")
    expect(readFileSync(path.join(dist, "src/models/item.js"), "utf-8")).toBe(
      "transformed:src/models/item.ts"
    )
    expect(readFileSync(path.join(dist, "src/service.js"), "utf-8")).toBe(
      "transformed:src/service.ts"
    )
    expect(existsSync(path.join(dist, "src/admin/widget.js"))).toBe(false)
  })
})

describe("Compiler.developPluginAdminExtensions", () => {
  let projectRoot: string
  let watcher: EventEmitter
  const mockedWatch = watch as unknown as jest.Mock

  const flush = async () => {
    for (let i = 0; i < 50; i++) {
      await new Promise((resolve) => setImmediate(resolve))
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] })
    projectRoot = mkdtempSync(path.join(os.tmpdir(), "medusa-compiler-"))
    watcher = new EventEmitter()
    mockedWatch.mockReturnValue(watcher)
  })

  afterEach(() => {
    jest.useRealTimers()
    rmSync(projectRoot, { recursive: true, force: true })
  })

  it("does nothing when src/admin does not exist", async () => {
    const bundler = { plugin: jest.fn() }

    await new Compiler(projectRoot, logger).developPluginAdminExtensions(
      bundler
    )

    expect(bundler.plugin).not.toHaveBeenCalled()
    expect(mockedWatch).not.toHaveBeenCalled()
  })

  it("does not watch the entry file generated by the admin build", async () => {
    mkdirSync(path.join(projectRoot, "src/admin"), { recursive: true })
    const bundler = { plugin: jest.fn().mockResolvedValue(undefined) }

    await new Compiler(projectRoot, logger).developPluginAdminExtensions(
      bundler
    )

    const { ignored } = mockedWatch.mock.calls[0][1]
    const isIgnored = (file: string) =>
      ignored.some((rule: string | RegExp) =>
        typeof rule === "string" ? file.includes(rule) : rule.test(file)
      )
    expect(isIgnored("__admin-extensions__.js")).toBe(true)
    expect(isIgnored(path.join("widgets", "__admin-extensions__.js"))).toBe(
      true
    )
    expect(isIgnored("widgets/product-widget.tsx")).toBe(false)
  })

  it("rebuilds once per change and never overlaps builds", async () => {
    mkdirSync(path.join(projectRoot, "src/admin"), { recursive: true })
    const resolvers: (() => void)[] = []
    let running = 0
    let maxRunning = 0
    const bundler = {
      plugin: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            running++
            maxRunning = Math.max(maxRunning, running)
            resolvers.push(() => {
              running--
              resolve()
            })
          })
      ),
    }
    const onBuild = jest.fn()

    const started = new Compiler(
      projectRoot,
      logger
    ).developPluginAdminExtensions(bundler, onBuild)
    await flush()
    resolvers.shift()!()
    await started
    expect(bundler.plugin).toHaveBeenCalledTimes(1)
    expect(onBuild).toHaveBeenCalledTimes(1)

    // A change starts a second build
    watcher.emit("change", "widget.tsx")
    jest.advanceTimersByTime(300)
    await flush()
    expect(bundler.plugin).toHaveBeenCalledTimes(2)

    // Changes made while it runs queue exactly one more build
    watcher.emit("change", "widget.tsx")
    jest.advanceTimersByTime(300)
    watcher.emit("add", "other.tsx")
    jest.advanceTimersByTime(300)
    await flush()
    expect(bundler.plugin).toHaveBeenCalledTimes(2)

    resolvers.shift()!()
    await flush()
    expect(bundler.plugin).toHaveBeenCalledTimes(3)
    resolvers.shift()!()
    await flush()

    // Nothing else is scheduled once the builds finish
    jest.advanceTimersByTime(5000)
    await flush()
    expect(bundler.plugin).toHaveBeenCalledTimes(3)
    expect(maxRunning).toBe(1)
    expect(onBuild).toHaveBeenCalledTimes(3)
  })
})
