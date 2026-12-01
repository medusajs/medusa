import {
  BuildManifest,
  loadWorkflowFromManifest,
  loadWorkflowHooksFromManifest,
} from "./build-manifest"
import {
  DeferredLoadError,
  DeferredLoadKind,
  DeferredLoadTarget,
} from "./deferred-load"
import { dynamicImport } from "./dynamic-import"

export type DeferredLoadFailure = {
  kind: DeferredLoadKind | "package"
  target: string
  reason: string
}

export type DeferredLoadCheck = {
  /**
   * How many deferred resources were loaded (or tried).
   */
  total: number
  failures: DeferredLoadFailure[]
}

/**
 * The lines the bundle's `check` command prints: one per failure, then a
 * summary.
 */
export function formatDeferredLoadCheck({
  total,
  failures,
}: DeferredLoadCheck) {
  return [
    ...failures.map(
      ({ kind, target, reason }) =>
        `Failed to load ${kind} ${target}: ${reason}`
    ),
    failures.length
      ? `${failures.length} of ${total} deferred resources failed to load`
      : `Loaded ${total} deferred resources`,
  ].join("\n")
}

/**
 * Loads every file a build manifest deferred, once, the way the running app
 * loads it on first use (routes, middlewares and subscribers through
 * `dynamicImport`, workflows and their hook files through the registries'
 * loaders), and collects what fails instead of throwing. Loading evaluates
 * the files, so the caller is responsible for what that may touch (e.g. the
 * workflow scheduler's storage). Workflows and hooks are looked up in the
 * global build manifest, which must be `manifest`.
 */
export async function checkDeferredLoads(
  manifest: BuildManifest
): Promise<DeferredLoadCheck> {
  const failures: DeferredLoadFailure[] = []
  let total = 0

  const attempt = async (
    what: DeferredLoadTarget,
    load: () => unknown | Promise<unknown>
  ) => {
    total++
    try {
      await load()
    } catch (err) {
      // Nested loads (a workflow's step files) may already be wrapped
      const { kind, target, hint, cause } =
        DeferredLoadError.isDeferredLoadError(err)
          ? err
          : new DeferredLoadError(what, err)
      // One line: Node's "Require stack" and the like follow the first. The
      // hint says what to do about a missing file or package, the only
      // failure it is specific to.
      const message = String(
        cause instanceof Error ? cause.message : cause
      ).split("\n")[0]
      const missing = /MODULE_NOT_FOUND/.test((cause as any)?.code ?? "")
      failures.push({
        kind,
        target,
        reason: missing ? `${message} ${hint}` : message,
      })
    }
  }

  const importFiles = async (
    kind: DeferredLoadKind,
    files: string[],
    verify?: (file: string, fileExports: Record<string, any>) => void
  ) => {
    for (const file of files) {
      await attempt({ kind, target: file, file }, async () =>
        verify?.(file, await dynamicImport(file))
      )
    }
  }

  await importFiles(
    "route",
    Object.keys(manifest.routes ?? {}),
    (file, fileExports) => {
      for (const method of manifest.routes![file].methods) {
        if (typeof fileExports[method] !== "function") {
          throw new Error(`the file does not export a ${method} handler`)
        }
      }
    }
  )
  await importFiles("middleware", Object.keys(manifest.middlewares ?? {}))
  await importFiles(
    "subscriber",
    Object.keys(manifest.subscribers ?? {}),
    (file, fileExports) => {
      if (typeof fileExports.default !== "function") {
        throw new Error("the file does not export a default handler")
      }
    }
  )

  // Through the registries' own entry points, which guard against a file
  // being asked for again while it evaluates (a workflow's file looks its
  // own id up when it registers it)
  for (const id of Object.keys(manifest.workflows ?? {})) {
    await attempt(
      { kind: "workflow", target: id, file: manifest.workflows![id] },
      () => loadWorkflowFromManifest(id)
    )
  }
  // After the workflows, which hook files import
  for (const id of Object.keys(manifest.workflowHooks ?? {})) {
    await attempt(
      {
        kind: "workflow-hook",
        target: id,
        file: manifest.workflowHooks![id][0],
      },
      () => loadWorkflowHooksFromManifest(id)
    )
  }

  return { total, failures }
}
