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

/** The most lines of a list that are logged */
const MAX_LISTED = 20

/**
 * The lines, at most `MAX_LISTED` of them, then how many were left out.
 */
export function capList(lines: string[], max = MAX_LISTED) {
  return lines.length > max
    ? [...lines.slice(0, max), `and ${lines.length - max} more`]
    : lines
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

/**
 * The log line for a verification of the manifest, which loads the resource
 * files and compares what that finds with what reading found.
 */
export function describeVerification(verification?: Collected["verification"]) {
  if (!verification) {
    return undefined
  }
  return `Verified the manifest against loading the files: ${verification.different.length} different, ${verification.onlyByLoading.length} only found by loading, ${verification.onlyByReading.length} only found by reading (${verification.expected} more only found by loading, expected: they are files that load at boot), ${verification.failedToLoad?.length ?? 0} failed to load`
}

/**
 * The warning for what a verification found that it should not have. Nothing
 * when there is none.
 */
export function describeVerificationProblems(
  verification?: Collected["verification"]
) {
  if (!verification) {
    return undefined
  }
  const sections: [string, string[]][] = [
    ["Recorded differently by reading and loading", verification.different],
    ["Found by loading only", verification.onlyByLoading],
    ["Found by reading only", verification.onlyByReading],
    ["Failed to load", verification.failedToLoad ?? []],
  ]
  const lines = sections
    .filter(([, list]) => list.length)
    .flatMap(([title, list]) => [
      `${title}:`,
      ...capList(list).map((line) => `  ${line}`),
    ])
  return lines.length
    ? ["The build manifest does not match loading the files:", ...lines].join(
        "\n"
      )
    : undefined
}
