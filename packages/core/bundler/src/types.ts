import type { Logger } from "@medusajs/framework/types"
import type { BuildManifest } from "@medusajs/framework/utils"

/**
 * What the collection pass found by booting the compiled app.
 */
export type Collected = {
  manifest: BuildManifest
  kept: Record<string, string>
  /**
   * Resource files that could not be described from their source, with why.
   * They load at boot (also listed in `kept`).
   */
  unreadable?: Record<string, string>
  moduleDirs: string[]
  /** Every `resolve` named in the app's configuration */
  configured: string[]
  pluginDirs: string[]
  resolutions: Record<string, string>
  reads: string[]
  /**
   * Files the collection pass loaded, and every file the manifest references.
   * The bundler finds the `@medusajs/*` packages to scan into the bundle from
   * them.
   */
  loaded: string[]
  /** `bundle.include` from the configuration: files to ship with the bundle */
  include: string[]
  /**
   * `bundle.external` from the configuration: packages kept out of the
   * bundle. An older `@medusajs/medusa` doesn't return it: read it as empty.
   */
  external: string[]
}

export type BundleBackendOptions = {
  /** The project's directory */
  directory: string
  /** The compiled backend (`.medusa/server`) the bundle is written to */
  outDir: string
  logger: Logger
  /**
   * The `dist` folder of `@medusajs/medusa`: the bundle's start and migrate
   * commands, the commands left out of it and the module entries are all
   * found from here.
   */
  medusaDist: string
  /** Runs the collection pass (done by `@medusajs/medusa`) */
  collect: () => Promise<Collected>
  /**
   * Also write what the bundle is made of (`medusa-bundle.analysis.json`),
   * for `medusa bundle:analyze`
   */
  analyze?: boolean
}
