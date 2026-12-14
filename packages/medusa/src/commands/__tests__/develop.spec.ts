import { EventEmitter } from "events"

const mockWatcher = new EventEmitter()
const mockFork = jest.fn()
const mockExecSync = jest.fn()

jest.mock("child_process", () => ({
  fork: (...args) => mockFork(...args),
  execSync: (...args) => mockExecSync(...args),
}))

jest.mock("chokidar", () => ({
  watch: jest.fn(() => mockWatcher),
}))

jest.mock("@medusajs/framework", () => ({
  MEDUSA_CLI_PATH: "/medusa/cli/dist/index.js",
}))

jest.mock("@medusajs/framework/utils", () => ({
  ContainerRegistrationKeys: { LOGGER: "logger" },
  FeatureFlag: { isFeatureEnabled: jest.fn(() => false) },
}))

jest.mock("@medusajs/telemetry", () => ({
  Store: jest.fn(),
}))

jest.mock("../../feature-flags/backend-hmr", () => ({
  __esModule: true,
  default: { key: "backend_hmr" },
}))

const mockLogger = { info: jest.fn(), error: jest.fn() }

jest.mock("../../loaders", () => ({
  initializeContainer: jest.fn(async () => ({
    resolve: () => mockLogger,
  })),
}))

jest.mock("../../utils/claude-code-plugin", () => ({
  promptClaudeCodePlugin: jest.fn(),
}))

jest.mock("../utils/lint-project", () => ({
  runLintStep: jest.fn(),
}))

import { FeatureFlag } from "@medusajs/framework/utils"
import develop from "../develop"

const createChildProcess = (pid: number) => {
  const child = new EventEmitter() as EventEmitter & {
    pid: number
    kill: jest.Mock
    send: jest.Mock
  }
  child.pid = pid
  child.kill = jest.fn()
  child.send = jest.fn()
  return child
}

const flushPromises = () => new Promise((resolve) => setImmediate(resolve))

describe("develop command", () => {
  const originalPlatform = process.platform
  const originalArgv = process.argv

  beforeEach(() => {
    jest.clearAllMocks()
    mockWatcher.removeAllListeners()
    process.argv = ["node", "medusa", "develop"]
    jest.spyOn(process, "on").mockImplementation(() => process)

    let pid = 100
    mockFork.mockImplementation(() => createChildProcess(pid++))
  })

  afterEach(() => {
    Object.defineProperty(process, "platform", { value: originalPlatform })
    process.argv = originalArgv
    jest.restoreAllMocks()
  })

  it("should start a new server on Windows when killing an already exited child fails", async () => {
    Object.defineProperty(process, "platform", { value: "win32" })
    mockExecSync.mockImplementation(() => {
      throw new Error("Command failed: taskkill /PID 100 /F /T")
    })

    await develop({
      types: false,
      directory: "/project",
      lint: false,
      fix: false,
    })
    expect(mockFork).toHaveBeenCalledTimes(1)

    mockWatcher.emit("unlink", "src/api/probe/route.ts")
    await flushPromises()

    expect(mockExecSync).toHaveBeenCalledWith("taskkill /PID 100 /F /T")
    expect(mockFork).toHaveBeenCalledTimes(2)

    mockWatcher.emit("change", "src/api/other/route.ts")
    await flushPromises()

    expect(mockExecSync).toHaveBeenLastCalledWith("taskkill /PID 101 /F /T")
    expect(mockFork).toHaveBeenCalledTimes(3)
  })

  it("should kill the running child and start a new server on file change", async () => {
    Object.defineProperty(process, "platform", { value: "linux" })

    await develop({
      types: false,
      directory: "/project",
      lint: false,
      fix: false,
    })
    const firstChild = mockFork.mock.results[0].value

    mockWatcher.emit("change", "src/api/route.ts")
    await flushPromises()

    expect(firstChild.kill).toHaveBeenCalledWith("SIGINT")
    expect(mockFork).toHaveBeenCalledTimes(2)
  })

  describe("with backend HMR", () => {
    const startHmrServer = async () => {
      Object.defineProperty(process, "platform", { value: "linux" })
      jest.mocked(FeatureFlag.isFeatureEnabled).mockReturnValueOnce(true)

      await develop({
        types: false,
        directory: "/project",
        lint: false,
        fix: false,
      })

      return mockFork.mock.results[0].value
    }

    it("should send reloads one at a time, and the changes made during one together after it", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "src/api/a/route.ts")
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(1)
      expect(child.send).toHaveBeenLastCalledWith(
        expect.objectContaining({
          changes: [{ action: "change", file: "/project/src/api/a/route.ts" }],
        })
      )

      mockWatcher.emit("change", "src/api/b/route.ts")
      mockWatcher.emit("unlink", "src/api/c/route.ts")
      mockWatcher.emit("change", "src/api/b/route.ts")
      await flushPromises()
      // Still waiting for the first reload
      expect(child.send).toHaveBeenCalledTimes(1)

      child.emit("message", { type: "hmr-result", success: true })
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(2)
      expect(child.send).toHaveBeenLastCalledWith(
        expect.objectContaining({
          changes: [
            { action: "change", file: "/project/src/api/b/route.ts" },
            { action: "unlink", file: "/project/src/api/c/route.ts" },
          ],
        })
      )

      child.emit("message", { type: "hmr-result", success: true })
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(2)
      expect(mockFork).toHaveBeenCalledTimes(1)
    })

    it("should restart the server when a change comes before it can reload", async () => {
      const child = await startHmrServer()

      mockWatcher.emit("change", "src/api/route.ts")
      await flushPromises()

      expect(child.send).not.toHaveBeenCalled()
      expect(child.kill).toHaveBeenCalledWith("SIGINT")
      expect(mockFork).toHaveBeenCalledTimes(2)
    })

    it("should restart the server when it exits during a reload", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "src/api/route.ts")
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(1)

      child.emit("exit", 1)
      await flushPromises()

      expect(mockFork).toHaveBeenCalledTimes(2)
      expect(mockLogger.info).toHaveBeenCalledWith(
        "[HMR] Restarting server: dev server exited during reload"
      )
    })

    it("should log the failure reason when HMR reload fails and restarts", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "medusa-config.ts")
      await flushPromises()

      child.emit("message", {
        type: "hmr-result",
        success: false,
        reason: "File medusa-config.ts is not managed by the dev server HMR.",
      })
      await flushPromises()

      expect(mockFork).toHaveBeenCalledTimes(2)
      expect(mockLogger.info).toHaveBeenCalledWith(
        "[HMR] Restarting server: File medusa-config.ts is not managed by the dev server HMR."
      )
    })

    it("should summarize multi-file batches on a single log line", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "src/api/a/route.ts")
      await flushPromises()
      expect(mockLogger.info).toHaveBeenCalledWith(
        "[HMR] modified src/api/a/route.ts: reloading dev server"
      )

      // Queue 5 changes while the first reload is in flight
      mockWatcher.emit("change", "src/api/1/route.ts")
      mockWatcher.emit("change", "src/api/2/route.ts")
      mockWatcher.emit("change", "src/api/3/route.ts")
      mockWatcher.emit("change", "src/api/4/route.ts")
      mockWatcher.emit("change", "src/api/5/route.ts")

      child.emit("message", { type: "hmr-result", success: true })
      await flushPromises()

      expect(mockLogger.info).toHaveBeenCalledWith(
        "[HMR] 5 files changed (src/api/1/route.ts, src/api/2/route.ts, src/api/3/route.ts, +2 more): reloading dev server"
      )

      child.emit("message", { type: "hmr-result", success: true })
      await flushPromises()
    })

    it("should keep the server alive when reload fails with restart: false", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "src/api/broken/route.ts")
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(1)

      child.emit("message", {
        type: "hmr-result",
        success: false,
        restart: false,
      })
      await flushPromises()

      expect(child.kill).not.toHaveBeenCalled()
      expect(mockFork).toHaveBeenCalledTimes(1)

      // Next save goes to the same running child
      mockWatcher.emit("change", "src/api/broken/route.ts")
      await flushPromises()
      expect(child.send).toHaveBeenCalledTimes(2)

      child.emit("message", { type: "hmr-result", success: true })
      await flushPromises()
    })

    it("should restart the server when reload fails with restart: true", async () => {
      const child = await startHmrServer()
      child.emit("message", { type: "hmr-ready" })

      mockWatcher.emit("change", "medusa-config.ts")
      await flushPromises()

      child.emit("message", {
        type: "hmr-result",
        success: false,
        restart: true,
      })
      await flushPromises()

      expect(child.kill).toHaveBeenCalledWith("SIGINT")
      expect(mockFork).toHaveBeenCalledTimes(2)
    })
  })
})
