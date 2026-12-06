import { MEDUSA_CLI_PATH } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  FeatureFlag,
} from "@medusajs/framework/utils"
import { Store } from "@medusajs/telemetry"
import { ChildProcess, execSync, fork } from "child_process"
import type { FSWatcher } from "chokidar" with { "resolution-mode": "import" }
import { EOL } from "os"
import path from "path"
import BackendHmrFeatureFlag from "../feature-flags/backend-hmr"
import { initializeContainer } from "../loaders"
import { promptClaudeCodePlugin } from "../utils/claude-code-plugin"
import { runLintStep } from "./utils/lint-project"

const defaultConfig = {
  padding: 5,
  borderColor: `blue`,
  borderStyle: "double" as const,
}

export default async function ({ types, directory, lint, fix }) {
  const container = await initializeContainer(directory, {
    skipDbConnection: true,
  })
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  // Lint once at startup, before the dev server is forked. On lint errors this
  // exits 1 and the child server process is never spawned. Always quiet during
  // develop — only errors are surfaced, warnings are suppressed.
  await runLintStep({
    directory,
    lint,
    fix,
    quiet: true,
    logger,
    failureSuffix: "Dev server not started.",
  })

  const isBackendHmrEnabled = FeatureFlag.isFeatureEnabled(
    BackendHmrFeatureFlag.key
  )

  const reloadActionVerb = isBackendHmrEnabled ? "reloading" : "restarting"
  const logSource = isBackendHmrEnabled ? "[HMR]" : "[Watcher]"

  if (isBackendHmrEnabled) {
    logger.info(
      `${logSource} Using backend HMR dev server (reload on file change)`
    )
  } else {
    logger.info(
      `${logSource} Using standard dev server (restart on file change)`
    )
  }

  const args = process.argv

  const argv =
    process.argv.indexOf("--") !== -1
      ? process.argv.slice(process.argv.indexOf("--") + 1)
      : []

  args.shift()
  args.shift()
  args.shift()

  /**
   * The `--lint` / `--no-lint` / `--fix` flags are consumed by the develop
   * command itself (see runLintStep above). They are not recognized by the
   * forked `start` command, which runs in strict mode and would reject them, so
   * strip them before forwarding the remaining args.
   */
  const startArgs = args.filter(
    (arg) => !/^--(no-)?(lint|fix)(=.*)?$/.test(arg)
  )

  if (types) {
    startArgs.push("--types")
  }

  /**
   * Re-constructing the path to Medusa CLI to execute the
   * start command.
   */

  const cliPath = path.resolve(MEDUSA_CLI_PATH, "..", "..", "cli.js")

  /**
   * Reloads the dev server for a file change, and returns whether it
   * restarted it.
   */
  async function handleFileChange(
    action: "add" | "change" | "unlink",
    file: string
  ): Promise<boolean> {
    const actionVerb =
      action === "add"
        ? "created"
        : action === "change"
          ? "modified"
          : "removed"

    const now = performance.now()
    logger.info(
      `${logSource} ${actionVerb} ${path.relative(
        directory,
        file
      )} ${actionVerb}: ${reloadActionVerb} dev server`
    )

    const restarted = await devServer.restart(action, file)

    const duration = performance.now() - now
    logger.info(`${logSource} Reloaded in ${duration.toFixed(2)}ms`)

    return restarted
  }

  const devServer = {
    childProcess: null as ChildProcess | null,
    watcher: null as FSWatcher | null,
    /**
     * Whether the child process handles HMR reloads yet: it doesn't until it
     * has started, and a reload sent before that would get no answer
     */
    childReady: false,
    /**
     * File changes waiting to be handled, by file
     */
    pendingChanges: new Map<string, "add" | "change" | "unlink">(),
    handlingChanges: false,

    /**
     * Start the development server by forking a new process.
     *
     * We do not kill the parent process when child process dies. This is
     * because sometimes the dev server can die because of programming
     * or logical errors and we can still watch the file system and
     * restart the dev server instead of asking the user to re-run
     * the command.
     */
    async start() {
      const forkOptions: any = {
        cwd: directory,
        env: {
          ...process.env,
          NODE_ENV: "development",
          ...(isBackendHmrEnabled && { MEDUSA_HMR_ENABLED: "true" }),
        },
        execArgv: argv,
      }

      // Enable IPC for HMR mode to communicate reload requests
      if (isBackendHmrEnabled) {
        forkOptions.stdio = ["inherit", "inherit", "inherit", "ipc"]
      }

      this.childReady = false
      this.childProcess = fork(cliPath, ["start", ...startArgs], forkOptions)

      if (isBackendHmrEnabled) {
        this.childProcess.on("message", (msg: any) => {
          if (msg?.type === "hmr-ready") {
            this.childReady = true
          }
        })
      }

      this.childProcess.on("error", (error) => {
        // @ts-ignore
        logger.error(`${logSource} Dev server failed to start`, error)
        logger.info(
          `${logSource} The server will restart automatically after your changes`
        )
      })
    },

    /**
     * Sends an HMR reload request to the child process and waits for result.
     * Returns true if reload succeeded, false if it failed.
     */
    async sendHmrReload(
      action: "add" | "change" | "unlink",
      file: string
    ): Promise<boolean> {
      return new Promise((resolve) => {
        const child = this.childProcess
        if (!child) {
          resolve(false)
          return
        }

        const finish = (success: boolean) => {
          clearTimeout(timeout)
          child.off("message", messageHandler)
          child.off("exit", exitHandler)
          resolve(success)
        }

        const timeout = setTimeout(() => finish(false), 30000) // 30s timeout

        const messageHandler = (msg: any) => {
          if (msg?.type === "hmr-result") {
            finish(msg.success === true)
          }
        }

        // The child crashed while reloading: no answer is coming
        const exitHandler = () => finish(false)

        child.on("message", messageHandler)
        child.once("exit", exitHandler)
        child.send({
          type: "hmr-reload",
          action,
          file: path.resolve(directory, file),
          rootDirectory: directory,
        })
      })
    },

    /**
     * Restarts the development server by cleaning up the existing
     * child process and forking a new one. In HMR mode, it asks the child
     * process to reload the file instead, and restarts only if that fails.
     *
     * Returns whether it restarted the server.
     */
    async restart(
      action: "add" | "change" | "unlink",
      file: string
    ): Promise<boolean> {
      if (isBackendHmrEnabled && this.childProcess && this.childReady) {
        const success = await this.sendHmrReload(action, file)

        if (success) {
          return false
        }

        // HMR reload failed, kill the process and restart
        logger.info(`${logSource} HMR reload failed, restarting server...`)
      }

      if (this.childProcess) {
        this.childProcess.removeAllListeners()
        if (process.platform === "win32") {
          try {
            execSync(`taskkill /PID ${this.childProcess.pid} /F /T`)
          } catch {
            // taskkill fails when the child already exited, e.g. after a failed boot
          }
        } else {
          this.childProcess.kill("SIGINT")
        }
      }
      await this.start()
      return true
    },

    /**
     * Queues a file change. Changes are handled one at a time, and the ones
     * made while one is handled are handled together after it, so reloads
     * never overlap.
     */
    queueChange(action: "add" | "change" | "unlink", file: string) {
      this.pendingChanges.set(file, action)

      if (!this.handlingChanges) {
        void this.handleChanges()
      }
    },

    async handleChanges() {
      this.handlingChanges = true

      try {
        while (this.pendingChanges.size) {
          const changes = [...this.pendingChanges]
          this.pendingChanges.clear()

          for (const [file, action] of changes) {
            const restarted = await handleFileChange(action, file)

            // The new server loads the rest of the changed files as they are
            if (restarted) {
              break
            }
          }
        }
      } finally {
        this.handlingChanges = false
      }
    },

    /**
     * Watches the entire file system and ignores the following files
     *
     * - Dot files
     * - node_modules
     * - dist
     * - src/admin/**
     */
    async watch() {
      const { watch } = await import("chokidar")
      this.watcher = watch(".", {
        ignoreInitial: true,
        cwd: directory,
        ignored: [
          /(^|[\\/\\])\../,
          "node_modules",
          "dist",
          "static",
          "private",
          "src/admin",
          ".medusa",
        ],
      })

      this.watcher.on("add", (file) => this.queueChange("add", file))
      this.watcher.on("change", (file) => this.queueChange("change", file))
      this.watcher.on("unlink", (file) => this.queueChange("unlink", file))

      this.watcher.on("ready", function () {
        logger.info(
          `${logSource} Watching filesystem to reload dev server on file change`
        )
      })
    },
  }

  process.on("SIGINT", async () => {
    const configStore = new Store()
    const hasPrompted = configStore.getConfig("star.prompted") ?? false
    if (!hasPrompted) {
      const defaultMessage =
        `✨ Thanks for using Medusa. ✨${EOL}${EOL}` +
        `If you liked it, please consider starring us on GitHub${EOL}` +
        `https://medusajs.com/star${EOL}` +
        `${EOL}` +
        `Note: you will not see this message again.`

      const { default: boxen } = await import("boxen")
      console.log()
      console.log(boxen(defaultMessage, defaultConfig))

      configStore.setConfig("star.prompted", true)
    }
    await promptClaudeCodePlugin()
    process.exit(0)
  })

  await devServer.start()
  await devServer.watch()
}
