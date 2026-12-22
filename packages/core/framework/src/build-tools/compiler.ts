import type { AdminOptions, ConfigModule, Logger } from "@medusajs/types"
import { FileSystem, getConfigFile, getResolvedPlugins } from "@medusajs/utils"
import { spawn } from "child_process"
import { access, constants, copyFile, mkdir, rm, writeFile } from "fs/promises"
import path from "path"
import type tsStatic from "typescript"
import { isFileIgnored } from "./compiler-utils"

/**
 * The compiler exposes the opinionated APIs for compiling Medusa
 * applications and plugins. You can perform the following
 * actions.
 *
 * - loadTSConfigFile: Load and parse the TypeScript config file. All errors
 *   will be reported using the logger.
 *
 * - buildAppBackend: Compile the Medusa application backend source code to the
 *   ".medusa/server" directory. The admin source and integration-tests are
 *   skipped.
 *
 * - buildAppFrontend: Compile the admin extensions using the "@medusjs/admin-bundler"
 *   package. Admin can be compiled for self hosting (aka adminOnly), or can be compiled
 *   to be bundled with the backend output.
 */
export class Compiler {
  #logger: Logger
  #projectRoot: string
  #tsConfigPath: string
  #pluginsDistFolder: string
  #backendIgnoreFiles: string[]
  #adminOnlyDistFolder: string
  #tsCompiler?: typeof tsStatic

  constructor(projectRoot: string, logger: Logger) {
    this.#projectRoot = projectRoot
    this.#logger = logger
    this.#tsConfigPath = path.join(this.#projectRoot, "tsconfig.json")
    this.#adminOnlyDistFolder = path.join(this.#projectRoot, ".medusa/admin")
    this.#pluginsDistFolder = path.join(this.#projectRoot, ".medusa/server")
    this.#backendIgnoreFiles = [
      "integration-tests",
      "test",
      "unit-tests",
      "src/admin",
    ]
  }

  /**
   * Util to track duration using hrtime
   */
  #trackDuration() {
    const startTime = process.hrtime()
    return {
      getSeconds() {
        const duration = process.hrtime(startTime)
        return (duration[0] + duration[1] / 1e9).toFixed(2)
      },
    }
  }

  /**
   * Returns the dist folder from the tsconfig.outDir property
   * or uses the ".medusa/server" folder
   */
  #computeDist(tsConfig: { options: { outDir?: string } }): string {
    const distFolder = tsConfig.options.outDir ?? ".medusa/server"
    return path.isAbsolute(distFolder)
      ? distFolder
      : path.join(this.#projectRoot, distFolder)
  }

  /**
   * Imports and stores a reference to the TypeScript compiler.
   * We dynamically import "typescript", since its is a dev
   * only dependency
   */
  async #loadTSCompiler() {
    if (!this.#tsCompiler) {
      this.#tsCompiler = await import("typescript")
    }
    return this.#tsCompiler
  }

  /**
   * TypeScript 7 exposes only its version from the "typescript" import and
   * has no emit API, so its builds run the "tsc" binary instead
   */
  async #usesTscBinary() {
    const ts = await this.#loadTSCompiler()
    return parseInt(ts.version, 10) >= 7
  }

  /**
   * Runs the "tsc" binary of the installed "typescript" package from
   * the project root. The stdout is returned when "captureOutput"
   * is true, otherwise it is printed to the console
   */
  #runTsc(
    args: string[],
    captureOutput: boolean
  ): Promise<{ exitCode: number | null; output: string }> {
    const tscPath = path.join(
      path.dirname(require.resolve("typescript/package.json")),
      "bin",
      "tsc"
    )

    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [tscPath, ...args], {
        cwd: this.#projectRoot,
        stdio: ["ignore", captureOutput ? "pipe" : "inherit", "inherit"],
      })

      let output = ""
      child.stdout?.on("data", (chunk) => (output += chunk))
      child.on("error", reject)
      child.on("close", (exitCode) => resolve({ exitCode, output }))
    })
  }

  /**
   * Copies the file to the destination without throwing any
   * errors if the source file is missing
   */
  async #copy(source: string, destination: string) {
    let sourceExists = false
    try {
      await access(source, constants.F_OK)
      sourceExists = true
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error
      }
    }

    if (sourceExists) {
      await copyFile(path.join(source), path.join(destination))
    }
  }

  /**
   * Copies package manager files from the project root
   * to the specified dist folder
   */
  async #copyPkgManagerFiles(dist: string) {
    /**
     * Copying package manager files
     */
    await this.#copy(
      path.join(this.#projectRoot, "package.json"),
      path.join(dist, "package.json")
    )
    await this.#copy(
      path.join(this.#projectRoot, "yarn.lock"),
      path.join(dist, "yarn.lock")
    )
    await this.#copy(
      path.join(this.#projectRoot, "pnpm.lock"),
      path.join(dist, "pnpm.lock")
    )
    await this.#copy(
      path.join(this.#projectRoot, "package-lock.json"),
      path.join(dist, "package-lock.json")
    )
  }

  /**
   * Removes the directory and its children recursively and
   * ignores any errors
   */
  async #clean(path: string) {
    await rm(path, { recursive: true }).catch(() => {})
  }

  /**
   * Returns a boolean indicating if a file extension belongs
   * to a JavaScript or TypeScript file
   */
  #isScriptFile(filePath: string) {
    if (filePath.endsWith(".ts") && !filePath.endsWith(".d.ts")) {
      return true
    }
    return filePath.endsWith(".js")
  }

  /**
   * Loads the medusa config file and prints the error to
   * the console (in case of any errors). Otherwise, the
   * file path and the parsed config is returned
   */
  async #loadMedusaConfig() {
    const { configModule, configFilePath, error } =
      await getConfigFile<ConfigModule>(this.#projectRoot, "medusa-config")
    if (error) {
      this.#logger.error(`Failed to load medusa-config.(js|ts) file`)
      this.#logger.error(error)
      return
    }

    return { configFilePath, configModule }
  }

  /**
   * Prints typescript diagnostic messages
   */
  #printDiagnostics(ts: typeof tsStatic, diagnostics: tsStatic.Diagnostic[]) {
    if (diagnostics.length) {
      console.error(
        ts.formatDiagnosticsWithColorAndContext(
          diagnostics,
          ts.createCompilerHost({})
        )
      )
    }
  }

  /**
   * Passes the backend source files through the transformer and writes
   * the result to the dist folder, replacing the emitted output
   */
  async #transformEmittedFiles(
    tsConfig: tsStatic.ParsedCommandLine,
    transformer: (filePath: string) => Promise<string>,
    dist: string
  ) {
    const fs = new FileSystem(dist)
    const files = tsConfig.fileNames.filter((fileName) => {
      const relativeFileName = path.relative(this.#projectRoot, fileName)
      return (
        this.#isScriptFile(fileName) &&
        !isFileIgnored(relativeFileName, this.#backendIgnoreFiles)
      )
    })

    await Promise.all(
      files.map(async (file) => {
        const outputPath = path
          .relative(this.#projectRoot, file)
          .replace(/\.ts$/, ".js")
        try {
          await fs.create(outputPath, await transformer(file))
        } catch (error) {
          /**
           * Keep the output emitted by TypeScript for this file, so that
           * a single file that cannot be transformed does not stop the
           * develop process.
           */
          this.#logger.error(
            `Unable to transform "${path.relative(this.#projectRoot, file)}"`,
            error
          )
        }
      })
    )
  }

  /**
   * Given a tsconfig file, this method will write the compiled
   * output to the specified destination
   */
  async #emitBuildOutput(
    tsConfig: tsStatic.ParsedCommandLine,
    chunksToIgnore: string[],
    dist: string
  ): Promise<{ emitSkipped: boolean; hasErrors: boolean }> {
    const filesToCompile = tsConfig.fileNames.filter((fileName) => {
      const relativeFileName = path.relative(this.#projectRoot, fileName)
      return !isFileIgnored(relativeFileName, chunksToIgnore)
    })

    if (await this.#usesTscBinary()) {
      return await this.#emitBuildOutputWithTsc(tsConfig, filesToCompile, dist)
    }

    const ts = await this.#loadTSCompiler()

    /**
     * Create emit program to compile and emit output
     */
    const program = ts.createProgram(filesToCompile, {
      ...tsConfig.options,
      ...{
        outDir: dist,
        inlineSourceMap: !tsConfig.options.sourceMap,
      },
    })

    const emitResult = program.emit()
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .concat(emitResult.diagnostics)

    /**
     * Log errors (if any)
     */
    this.#printDiagnostics(ts, diagnostics)

    return {
      emitSkipped: emitResult.emitSkipped,
      hasErrors: diagnostics.length > 0,
    }
  }

  /**
   * Compiles the given files by running "tsc" with a temporary
   * tsconfig file that extends the project's tsconfig file
   */
  async #emitBuildOutputWithTsc(
    tsConfig: tsStatic.ParsedCommandLine,
    filesToCompile: string[],
    dist: string
  ): Promise<{ emitSkipped: boolean; hasErrors: boolean }> {
    const buildConfigDir = path.join(this.#projectRoot, ".medusa")
    const buildConfigPath = path.join(buildConfigDir, "tsconfig.build.json")

    await mkdir(buildConfigDir, { recursive: true })
    await writeFile(
      buildConfigPath,
      JSON.stringify({
        extends: this.#tsConfigPath,
        compilerOptions: {
          outDir: dist,
          // rootDir defaults to the tsconfig's own folder, which is ".medusa" here
          rootDir: path.resolve(
            this.#projectRoot,
            tsConfig.options.rootDir ?? "."
          ),
          inlineSourceMap: !tsConfig.options.sourceMap,
        },
        files: filesToCompile,
        include: [],
      })
    )

    try {
      const { exitCode } = await this.#runTsc(
        ["-p", buildConfigPath, "--pretty"],
        false
      )
      // tsc exits with 2 when it emits despite errors, and with 1 when it skips emitting
      return {
        emitSkipped: exitCode !== 0 && exitCode !== 2,
        hasErrors: exitCode !== 0,
      }
    } finally {
      await rm(buildConfigPath, { force: true })
    }
  }

  /**
   * Loads the TypeScript config file by running "tsc --showConfig"
   */
  async #loadTSConfigFileWithTsc(): Promise<
    tsStatic.ParsedCommandLine | undefined
  > {
    const { exitCode, output } = await this.#runTsc(
      ["--showConfig", "-p", this.#tsConfigPath],
      true
    )
    if (exitCode !== 0) {
      console.error(output)
      return
    }

    const { compilerOptions = {}, files = [] } = JSON.parse(output)
    // Options keep their tsconfig JSON form, so enums are strings ("es2021"), not ts enum values
    return {
      options: compilerOptions,
      fileNames: files.map((file: string) =>
        path.resolve(this.#projectRoot, file)
      ),
      errors: [],
    }
  }

  /**
   * Loads and parses the TypeScript config file. In case of an error, the errors
   * will be logged using the logger and undefined it returned
   */
  async loadTSConfigFile(): Promise<tsStatic.ParsedCommandLine | undefined> {
    if (await this.#usesTscBinary()) {
      return await this.#loadTSConfigFileWithTsc()
    }

    const ts = await this.#loadTSCompiler()
    let tsConfigErrors: tsStatic.Diagnostic[] = []

    const tsConfig = ts.getParsedCommandLineOfConfigFile(
      this.#tsConfigPath,
      {
        inlineSourceMap: true,
        excludes: [],
      },
      {
        ...ts.sys,
        useCaseSensitiveFileNames: true,
        getCurrentDirectory: () => this.#projectRoot,
        onUnRecoverableConfigFileDiagnostic: (error) =>
          (tsConfigErrors = [error]),
      }
    )

    /**
     * Push errors from the tsConfig parsed output to the
     * tsConfigErrors array.
     */
    if (tsConfig?.errors.length) {
      tsConfigErrors.push(...tsConfig.errors)
    }

    /**
     * Display all config errors using the diagnostics reporter
     */
    this.#printDiagnostics(ts, tsConfigErrors)

    /**
     * Return undefined when there are errors in parsing the config
     * file
     */
    if (tsConfigErrors.length) {
      return
    }

    return tsConfig
  }

  /**
   * Builds the application backend source code using
   * TypeScript's official compiler. Also performs
   * type-checking
   */
  async buildAppBackend(
    tsConfig: tsStatic.ParsedCommandLine
  ): Promise<boolean> {
    const tracker = this.#trackDuration()
    const dist = this.#computeDist(tsConfig)
    this.#logger.info("Compiling backend source...")

    /**
     * Step 1: Cleanup existing build output
     */
    this.#logger.info(
      `Removing existing "${path.relative(this.#projectRoot, dist)}" folder`
    )
    await this.#clean(dist)

    /**
     * Create first the target directory now that everything is clean
     */
    await mkdir(dist, { recursive: true })

    /**
     * Step 2: Compile TypeScript source code
     */
    const { emitSkipped, hasErrors } = await this.#emitBuildOutput(
      tsConfig,
      this.#backendIgnoreFiles,
      dist
    )

    /**
     * Exit early if no output is written to the disk
     */
    if (emitSkipped) {
      this.#logger.warn("Backend build completed without emitting any output")
      return false
    }

    /**
     * Step 3: Copy package manager files to the output folder
     */
    await this.#copyPkgManagerFiles(dist)

    /**
     * Notify about the state of build
     */
    if (hasErrors) {
      this.#logger.warn(
        `Backend build completed with errors (${tracker.getSeconds()}s)`
      )
      return false
    }

    this.#logger.info(
      `Backend build completed successfully (${tracker.getSeconds()}s)`
    )
    return true
  }

  /**
   * Builds the frontend source code of a Medusa application
   * using the "@medusajs/admin-bundler" package.
   */
  async buildAppFrontend(
    adminOnly: boolean,
    tsConfig: tsStatic.ParsedCommandLine,
    adminBundler: {
      build: (
        options: AdminOptions & {
          sources: string[]
          plugins: string[]
          outDir: string
        }
      ) => Promise<void>
    }
  ): Promise<boolean> {
    const tracker = this.#trackDuration()

    /**
     * Step 1: Load the medusa config file to read
     * admin options
     */
    const configFile = await this.#loadMedusaConfig()
    if (!configFile) {
      return false
    }

    /**
     * Return early when admin is disabled and we are trying to
     * create a bundled build for the admin.
     */
    if (configFile.configModule.admin.disable && !adminOnly) {
      this.#logger.info(
        "Skipping admin build, since its disabled inside the medusa-config file"
      )
      return true
    }

    /**
     * Warn when we are creating an admin only build, but forgot to disable
     * the admin inside the config file
     */
    if (!configFile.configModule.admin.disable && adminOnly) {
      this.#logger.warn(
        `You are building using the flag --admin-only but the admin is enabled in your medusa-config, If you intend to host the dashboard separately you should disable the admin in your medusa config`
      )
    }

    const plugins = await getResolvedPlugins(
      this.#projectRoot,
      configFile.configModule,
      true
    )

    const adminSources = plugins
      .map((plugin) =>
        plugin.admin?.type === "local" ? plugin.admin.resolve : undefined
      )
      .filter(Boolean) as string[]

    const adminPlugins = plugins
      .map((plugin) =>
        plugin.admin?.type === "package" ? plugin.admin.resolve : undefined
      )
      .filter(Boolean) as string[]

    try {
      this.#logger.info("Compiling frontend source...")
      await adminBundler.build({
        disable: false,
        sources: adminSources,
        plugins: adminPlugins,
        ...configFile.configModule.admin,
        outDir: adminOnly
          ? this.#adminOnlyDistFolder
          : path.join(this.#computeDist(tsConfig), "./public/admin"),
      })

      this.#logger.info(
        `Frontend build completed successfully (${tracker.getSeconds()}s)`
      )
      return true
    } catch (error) {
      this.#logger.error("Unable to compile frontend source")
      this.#logger.error(error)
      return false
    }
  }

  /**
   * Builds the application as one Vite app: the admin dashboard is the client
   * environment and `bundleServer` bundles the compiled backend (in the
   * build output directory) alongside it. Expects `buildAppBackend` to have
   * run.
   */
  async buildApp(
    tsConfig: tsStatic.ParsedCommandLine,
    adminBundler: {
      buildApp: (
        options: AdminOptions & {
          sources: string[]
          plugins: string[]
          outDir: string
        },
        hooks: { buildServer: () => Promise<void> }
      ) => Promise<void>
    },
    bundleServer: (outDir: string) => Promise<void>
  ): Promise<boolean> {
    const tracker = this.#trackDuration()
    const dist = this.#computeDist(tsConfig)

    const configFile = await this.#loadMedusaConfig()
    if (!configFile) {
      return false
    }

    try {
      if (configFile.configModule.admin.disable) {
        this.#logger.info("Bundling backend (admin is disabled)...")
        await bundleServer(dist)
      } else {
        const plugins = await getResolvedPlugins(
          this.#projectRoot,
          configFile.configModule,
          true
        )
        const sources = plugins
          .map((plugin) =>
            plugin.admin?.type === "local" ? plugin.admin.resolve : undefined
          )
          .filter(Boolean) as string[]
        const adminPlugins = plugins
          .map((plugin) =>
            plugin.admin?.type === "package" ? plugin.admin.resolve : undefined
          )
          .filter(Boolean) as string[]

        this.#logger.info("Building admin and bundling backend...")
        await adminBundler.buildApp(
          {
            disable: false,
            sources,
            plugins: adminPlugins,
            ...configFile.configModule.admin,
            outDir: path.join(dist, "./public/admin"),
          },
          { buildServer: () => bundleServer(dist) }
        )
      }

      this.#logger.info(
        `App build completed successfully (${tracker.getSeconds()}s)`
      )
      return true
    } catch (error) {
      this.#logger.error("Unable to build the app")
      this.#logger.error(error)
      return false
    }
  }

  /**
   * Compiles the plugin source code to JavaScript using the
   * TypeScript's official compiler.
   *
   * The TypeScript compiler does not rewrite the "paths" aliases. When
   * a "transformer" is provided, every compiled file is passed through it
   * after the emit, and its output replaces the one written by
   * TypeScript. This keeps the initial build consistent with the files
   * emitted later by "developPluginBackend".
   */
  async buildPluginBackend(
    tsConfig: tsStatic.ParsedCommandLine,
    transformer?: (filePath: string) => Promise<string>
  ) {
    const tracker = this.#trackDuration()
    const dist = this.#pluginsDistFolder
    this.#logger.info("Compiling plugin source...")

    /**
     * Step 1: Cleanup existing build output
     */
    this.#logger.info(
      `Removing existing "${path.relative(this.#projectRoot, dist)}" folder`
    )
    await this.#clean(dist)

    /**
     * Step 2: Compile TypeScript source code
     */
    const { emitSkipped, hasErrors } = await this.#emitBuildOutput(
      tsConfig,
      this.#backendIgnoreFiles,
      dist
    )

    /**
     * Exit early if no output is written to the disk
     */
    if (emitSkipped) {
      this.#logger.warn("Plugin build completed without emitting any output")
      return false
    }

    /**
     * Step 3: Replace the emitted files with the transformed output
     */
    if (transformer) {
      await this.#transformEmittedFiles(tsConfig, transformer, dist)
    }

    /**
     * Notify about the state of build
     */
    if (hasErrors) {
      this.#logger.warn(
        `Plugin build completed with errors (${tracker.getSeconds()}s)`
      )
      return false
    }

    this.#logger.info(
      `Plugin build completed successfully (${tracker.getSeconds()}s)`
    )
    return true
  }

  /**
   * Compiles the backend source code of a plugin project in watch
   * mode. Type-checking is disabled to keep compilation fast.
   *
   * The "onFileChange" argument can be used to get notified when
   * a file has changed.
   */
  async developPluginBackend(
    transformer: (filePath: string) => Promise<string>,
    onFileChange?: (
      filePath: string,
      action: "add" | "change" | "unlink"
    ) => void
  ) {
    const fs = new FileSystem(this.#pluginsDistFolder)
    await fs.createJson("medusa-plugin-options.json", {
      srcDir: path.join(this.#projectRoot, "src"),
    })

    const { watch } = await import("chokidar")
    const watcher = watch(["."], {
      ignoreInitial: true,
      cwd: this.#projectRoot,
      ignored: [
        /(^|[\\/\\])\../,
        "node_modules",
        "dist",
        "static",
        "private",
        ".medusa",
        ...this.#backendIgnoreFiles,
      ],
    })

    watcher.on("add", async (file) => {
      if (!this.#isScriptFile(file)) {
        return
      }
      const relativePath = path.relative(this.#projectRoot, file)
      const outputPath = relativePath.replace(/\.ts$/, ".js")

      this.#logger.info(`${relativePath} updated: Republishing changes`)
      await fs.create(outputPath, await transformer(file))

      onFileChange?.(file, "add")
    })
    watcher.on("change", async (file) => {
      if (!this.#isScriptFile(file)) {
        return
      }
      const relativePath = path.relative(this.#projectRoot, file)
      const outputPath = relativePath.replace(/\.ts$/, ".js")

      this.#logger.info(`${relativePath} updated: Republishing changes`)
      await fs.create(outputPath, await transformer(file))

      onFileChange?.(file, "change")
    })
    watcher.on("unlink", async (file) => {
      if (!this.#isScriptFile(file)) {
        return
      }
      const relativePath = path.relative(this.#projectRoot, file)
      const outputPath = relativePath.replace(/\.ts$/, ".js")

      this.#logger.info(`${relativePath} removed: Republishing changes`)
      await fs.remove(outputPath)
      onFileChange?.(file, "unlink")
    })

    watcher.on("ready", () => {
      this.#logger.info("watching for file changes")
    })
  }

  /**
   * Watches the plugin admin extensions (src/admin) and rebuilds them
   * using the admin bundler whenever a file changes. Builds never
   * overlap: changes made during a build trigger one more build
   * once the current one finishes.
   *
   * The "onBuild" argument is called after every successful rebuild
   * (the initial one included), so that the output can be republished.
   */
  async developPluginAdminExtensions(
    bundler: {
      plugin: (options: { root: string; outDir: string }) => Promise<void>
    },
    onBuild?: () => void
  ) {
    const adminDir = path.join(this.#projectRoot, "src/admin")
    try {
      await access(adminDir, constants.F_OK)
    } catch {
      return
    }

    let isBuilding = false
    let rebuildQueued = false
    let timer: NodeJS.Timeout | undefined

    const rebuild = async () => {
      if (isBuilding) {
        rebuildQueued = true
        return
      }
      isBuilding = true
      try {
        if (await this.buildPluginAdminExtensions(bundler)) {
          onBuild?.()
        }
      } finally {
        isBuilding = false
        if (rebuildQueued) {
          rebuildQueued = false
          void rebuild()
        }
      }
    }

    await rebuild()

    const { watch } = await import("chokidar")
    const watcher = watch(["."], {
      ignoreInitial: true,
      cwd: adminDir,
      ignored: [
        /(^|[\\/\\])\../,
        "node_modules",
        /**
         * The admin vite plugin writes and deletes this file on every
         * build. Watching it would make every build trigger another one.
         */
        /(^|[\\/\\])__admin-extensions__\.js$/,
      ],
    })

    const schedule = (file: string) => {
      this.#logger.info(`src/admin/${file} updated: Rebuilding admin`)
      clearTimeout(timer)
      timer = setTimeout(() => void rebuild(), 300)
    }
    watcher.on("add", schedule)
    watcher.on("change", schedule)
    watcher.on("unlink", schedule)
  }

  async buildPluginAdminExtensions(bundler: {
    plugin: (options: { root: string; outDir: string }) => Promise<void>
  }) {
    const tracker = this.#trackDuration()
    this.#logger.info("Compiling plugin admin extensions...")

    try {
      await bundler.plugin({
        root: this.#projectRoot,
        outDir: this.#pluginsDistFolder,
      })
      this.#logger.info(
        `Plugin admin extensions build completed successfully (${tracker.getSeconds()}s)`
      )
      return true
    } catch (error) {
      this.#logger.error(`Plugin admin extensions build failed`, error)
      return false
    }
  }
}
