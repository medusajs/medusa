import { deferredLoadSync, warnDeferredLoad } from "./deferred-load"

/**
 * Facts about the application collected at build time, so they don't have to
 * be computed (or files imported) while the server boots. Every field is
 * optional: anything missing is discovered at runtime as before.
 */
export interface BuildManifest {
  /**
   * Route files, keyed by absolute path, with what the router needs to
   * register them without importing the file.
   */
  routes?: Record<
    string,
    { methods: string[]; authenticate?: boolean; cors?: boolean }
  >
  /**
   * Subscriber files, keyed by absolute path.
   */
  subscribers?: Record<
    string,
    { config: Record<string, unknown>; handlerName?: string }
  >
  /**
   * Middleware files (`defineMiddlewares`), keyed by absolute path, with each
   * route's registration data. Middleware functions load on first request.
   */
  middlewares?: Record<
    string,
    {
      /**
       * The file exports an `errorHandler`. It loads on the first error.
       */
      errorHandler?: boolean
      /**
       * The file's `audit.namespaces`.
       */
      auditNamespaces?: string[]
      routes: {
        matcher: string | { regexp: string; flags: string }
        methods?: string[]
        policies?: unknown
        bodyParser?: unknown
        middlewareArity: number[]
        /**
         * The route sets an `additionalDataValidator`. The schema loads on the
         * first matching request.
         */
        additionalDataValidator?: boolean
        /**
         * The route's `audit` setting: a boolean as is, or `"deferred"` for an
         * `AuditRouteConfig` object, which loads on the first audited request.
         */
        audit?: boolean | "deferred"
      }[]
    }
  >
  /**
   * The query graph's GraphQL type definitions, cleaned and merged at build
   * time. Used when the loaded modules' schemas hash to `inputHash`.
   */
  graphqlSchema?: {
    inputHash: string
    typeDefs: string
    notFound: Record<string, Record<string, string>>
  }
  /**
   * Workflow id -> absolute path of the file that defines it.
   */
  workflows?: Record<string, string>
  /**
   * Files that only define workflows and can be loaded on first use.
   */
  lazyWorkflowFiles?: string[]
  /**
   * Workflow id -> files that register hook handlers on it. Those files load
   * before the workflow first runs instead of at boot.
   */
  workflowHooks?: Record<string, string[]>
  /**
   * Modules nothing uses during boot, keyed by module key, with what the app
   * needs from them at boot (their joiner config). They load on first use.
   *
   * Lazy modules are matched by module key only. The build must see the same
   * module configuration as the running app: a different implementation
   * registered under the same key at run time is still treated as lazy, and
   * its `onApplicationStart` hook does not run.
   */
  lazyModules?: Record<string, { joinerConfig: Record<string, any> | null }>
  /**
   * The translatable entities of every module, with their translatable
   * fields. A lazy module's data models aren't defined until it loads, so
   * `DmlEntity.getTranslatableEntities()` includes these until then.
   */
  translatableEntities?: { entity: string; fields: string[] }[]
}

const BUILD_MANIFEST_KEY = "__MEDUSA_BUILD_MANIFEST__"

const STATE_KEY = "__MEDUSA_BUILD_MANIFEST_STATE__"

type ManifestState = {
  /**
   * Set before the deferred files load, so re-entrant lookups don't start a
   * second pass.
   */
  deferredFilesLoaded: boolean
  loadingWorkflows: Set<string>
}

/**
 * Kept on `globalThis`: a project can end up with two copies of this package
 * in one process, and module-level state would then be split.
 */
function getState(): ManifestState {
  const g = globalThis as any
  return (g[STATE_KEY] ??= {
    deferredFilesLoaded: false,
    loadingWorkflows: new Set<string>(),
  })
}

/**
 * Installs the manifest. Installing one starts over: the deferred files count
 * as not loaded yet.
 */
export function setBuildManifest(manifest: BuildManifest | undefined) {
  getState().deferredFilesLoaded = false
  ;(globalThis as any)[BUILD_MANIFEST_KEY] = manifest
}

export function getBuildManifest(): BuildManifest | undefined {
  return (globalThis as any)[BUILD_MANIFEST_KEY]
}

/**
 * Loads the file defining a workflow that hasn't been registered yet. Returns
 * whether a file was loaded. Synchronous, so registry lookups can use it.
 */
export function loadWorkflowFromManifest(workflowId: string): boolean {
  const loadingWorkflows = getState().loadingWorkflows
  const file = getBuildManifest()?.workflows?.[workflowId]
  // While the file evaluates it registers the workflow itself, which looks
  // the id up again: don't recurse.
  if (!file || loadingWorkflows.has(workflowId)) {
    return false
  }

  loadingWorkflows.add(workflowId)
  try {
    deferredLoadSync({ kind: "workflow", target: workflowId, file }, () =>
      require(file)
    )
  } finally {
    loadingWorkflows.delete(workflowId)
  }
  return true
}

/**
 * Safety net for a workflow id that is looked up to be used (run or resolved
 * by an engine) and is neither registered nor loadable through
 * {@link loadWorkflowFromManifest}: the manifest can't tie every workflow to
 * its id (e.g. a helper that builds the id at runtime), so this loads every
 * file the manifest still defers, once per process, in this order: routes,
 * subscribers, lazy workflow files, workflow hook files, workflow files.
 * A file that fails to load is logged and skipped.
 *
 * Returns whether it loaded files: false when there is no manifest or it
 * already ran. Never call it for a lookup made while defining a workflow.
 */
export function loadDeferredFilesOnce(workflowId?: string): boolean {
  const manifest = getBuildManifest()
  const state = getState()
  if (!manifest || state.deferredFilesLoaded) {
    return false
  }
  state.deferredFilesLoaded = true

  const files = new Set<string>([
    ...Object.keys(manifest.routes ?? {}),
    ...Object.keys(manifest.subscribers ?? {}),
    ...(manifest.lazyWorkflowFiles ?? []),
    ...Object.values(manifest.workflowHooks ?? {}).flat(),
    ...Object.values(manifest.workflows ?? {}),
  ])

  warnDeferredLoad(
    `Workflow "${workflowId ?? "unknown"}" was not found and is not in the ` +
      `build manifest, so the ${files.size} deferred files were loaded to ` +
      `look for it.`
  )

  for (const file of files) {
    try {
      deferredLoadSync({ kind: "file", target: file, file }, () =>
        require(file)
      )
    } catch {
      // Already logged by deferredLoadSync, keep loading the others
    }
  }
  return true
}

const loadedHookFiles = new Set<string>()
const workflowsBeingDefined = new Set<string>()

/**
 * Marks a workflow as being defined. Hook files import the workflow they
 * attach to, so they can't load until its definition (and module) completes.
 */
export function setWorkflowBeingDefined(workflowId: string, defining: boolean) {
  if (defining) {
    workflowsBeingDefined.add(workflowId)
  } else {
    workflowsBeingDefined.delete(workflowId)
  }
}

/**
 * Whether a workflow constructor is running. Lookups must not load deferred
 * files then: hook files import the workflow they attach to.
 */
export function isWorkflowBeingDefined(): boolean {
  return workflowsBeingDefined.size > 0
}

/**
 * Loads the files registering hook handlers on a workflow, if the build
 * manifest deferred them. Must run before the workflow executes.
 */
export function loadWorkflowHooksFromManifest(workflowId: string) {
  if (workflowsBeingDefined.has(workflowId)) {
    return
  }
  for (const file of getBuildManifest()?.workflowHooks?.[workflowId] ?? []) {
    if (!loadedHookFiles.has(file)) {
      deferredLoadSync({ kind: "workflow-hook", target: file, file }, () =>
        require(file)
      )
      // Only once loaded: a failed load must surface again, not be skipped
      loadedHookFiles.add(file)
    }
  }
}

/**
 * Lets a build step record which file registers a hook on which workflow:
 * set to an array to collect `{ workflowId, hook, file }` entries.
 */
export const HOOK_REGISTRATIONS_KEY = "__MEDUSA_HOOK_REGISTRATIONS__"
