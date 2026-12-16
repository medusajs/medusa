/**
 * The bundle's file name and first line. `medusa start` only runs a file that
 * has both, so a project's own `server.ts` (compiled into the build output)
 * is never mistaken for a bundle.
 */
export const BUNDLE_FILE_NAME = "medusa-bundle.js"
export const BUNDLE_MARKER = "/* @medusajs/medusa bundle */"
export const MAIN_FILE_NAME = "medusa-bundle.main.js"
/**
 * The packages copied next to the bundle (the `nm:` keys of their
 * `package.json`), for the bundle's load check to verify they are still there.
 */
export const PACKAGES_FILE_NAME = "medusa-bundle.packages.json"

/**
 * Requires of external files resolved at build time are written as this
 * prefix plus the file's key; the entry maps them to where they're deployed.
 */
export const EXTERNAL_PREFIX = "medusa-key:"

/**
 * V8's code cache for the main file, made by the build. The launcher loads
 * the main file with it, which skips parsing the whole file at boot.
 */
export const CODE_CACHE_FILE_NAME = "medusa-bundle.main.cache"
/**
 * The parameters the main file's code is compiled with: those of Node's
 * CommonJS wrapper. The code cache is only valid for the same list.
 */
export const MAIN_PARAMETERS = [
  "exports",
  "require",
  "module",
  "__filename",
  "__dirname",
]

/**
 * The entry esbuild bundles, written into the output folder for the bundle
 * step only. The trace never follows it: it's gone by the time the trace
 * reaches it through a dynamic require that lists the output folder.
 */
export const ENTRY_FILE_NAME = "__medusa-entry.js"

/**
 * What the build compiled into the main file and what it still loads from
 * disk, for `medusa bundle:analyze`. Not part of the bundle: the build
 * keeps it out of the registry, like the other files here.
 */
export const ANALYSIS_FILE_NAME = "medusa-bundle.analysis.json"

/**
 * esbuild's source map of the main file, written only for the analysis and
 * deleted once it is reduced to the analysis's `positions`.
 */
export const SOURCE_MAP_FILE_NAME = "medusa-bundle.main.js.map"
