import type { BuildManifest } from "@medusajs/framework/utils"
import { packageNameOf } from "./packages"
import type { Collected } from "./types"

/**
 * Rewrites every file path in the manifest to its relocatable key.
 */
export function keyManifest(
  manifest: BuildManifest,
  toKey: (file: string) => string
) {
  const rekey = <T>(record?: Record<string, T>) =>
    record &&
    Object.fromEntries(
      Object.entries(record).map(([file, v]) => [toKey(file), v])
    )

  return {
    ...manifest,
    routes: rekey(manifest.routes),
    subscribers: rekey(manifest.subscribers),
    middlewares: rekey(manifest.middlewares),
    workflows:
      manifest.workflows &&
      Object.fromEntries(
        Object.entries(manifest.workflows).map(([id, file]) => [
          id,
          toKey(file),
        ])
      ),
    lazyWorkflowFiles: manifest.lazyWorkflowFiles?.map(toKey),
    workflowHooks:
      manifest.workflowHooks &&
      Object.fromEntries(
        Object.entries(manifest.workflowHooks).map(([id, files]) => [
          id,
          files.map(toKey),
        ])
      ),
  }
}

/**
 * The log line for the collected manifest. Counts the project's own routes and
 * workflows only (the application's and its plugins'), not the ones
 * `@medusajs/*` packages ship, which every project has.
 */
export function describeManifest(manifest: BuildManifest) {
  const isProject = (file: string) =>
    !packageNameOf(file)?.startsWith("@medusajs/")
  const routes = Object.keys(manifest.routes ?? {}).filter(isProject).length
  const workflows = Object.values(manifest.workflows ?? {}).filter(
    isProject
  ).length
  return `Collected build manifest: ${routes} routes, ${workflows} workflows`
}

/**
 * The log line for files that couldn't be described from their source (they
 * load at boot). Nothing when every file could be.
 */
export function describeUnreadable(unreadable?: Collected["unreadable"]) {
  const count = Object.keys(unreadable ?? {}).length
  if (!count) {
    return undefined
  }
  return `${count} ${
    count === 1 ? "file" : "files"
  } could not be described from their source and load at boot (the list is logged at debug level)`
}

/** The unreadable files with why, one per line, for the debug log */
export function listUnreadable(unreadable?: Collected["unreadable"]) {
  return Object.entries(unreadable ?? {}).map(
    ([file, reason]) => `${file}: ${reason}`
  )
}
