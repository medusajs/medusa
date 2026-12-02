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
  /**
   * Set when the collection pass also loaded the resource files and compared
   * what that finds with what reading found (`MEDUSA_BUNDLE_VERIFY_MANIFEST`).
   */
  verification?: {
    /** Both recorded it and the values differ */
    different: string[]
    /** Found by loading, not by reading, and no unreadable file explains it */
    onlyByLoading: string[]
    /** Found by reading, not by loading */
    onlyByReading: string[]
    /** Found only by loading and explained by an unreadable file */
    expected: number
    /** Files that threw when loaded for the comparison */
    failedToLoad?: string[]
  }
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
}
