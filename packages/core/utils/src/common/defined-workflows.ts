import {
  isWorkflowBeingDefined,
  loadDeferredFilesOnce,
  loadWorkflowFromManifest,
} from "./build-manifest"

/**
 * Workflows `createWorkflow` has defined in this process. A bundled app does
 * not import every workflow file at boot; looking one up loads its file,
 * which defines it here. A workflow whose id is only known at runtime is
 * found by loading every file the build manifest still defers, once.
 */
const definedWorkflows = new Map<string, unknown>()

/**
 * Set by the bundle collection pass to record workflows defined while modules
 * load. Absent otherwise.
 */
export const DEFINED_WORKFLOWS_KEY = "__MEDUSA_DEFINED_WORKFLOWS__"

export type DefinedWorkflowRecord = {
  id: string
  file?: string
  scheduled: boolean
}

const recordedIds = new WeakMap<DefinedWorkflowRecord[], Set<string>>()

/**
 * Keeps the first definition of an id: a file loaded a second time (e.g. from
 * another copy of its package) does not replace it. Unregister the id first
 * to define it again, as a reload does.
 */
export function registerDefinedWorkflow(
  id: string,
  workflow: unknown,
  record: { file?: string; scheduled: boolean }
) {
  if (!definedWorkflows.has(id)) {
    definedWorkflows.set(id, workflow)
  }

  const list = (globalThis as any)[DEFINED_WORKFLOWS_KEY] as
    DefinedWorkflowRecord[] | undefined
  if (!Array.isArray(list)) {
    return
  }
  let ids = recordedIds.get(list)
  if (!ids) {
    ids = new Set(list.map((entry) => entry.id))
    recordedIds.set(list, ids)
  }
  if (!ids.has(id)) {
    ids.add(id)
    list.push({ id, file: record.file, scheduled: record.scheduled })
  }
}

export function unregisterDefinedWorkflow(id: string) {
  definedWorkflows.delete(id)
}

/**
 * The workflow defined with `id`, loading it from the build manifest when it
 * has not been defined yet. Returns undefined when no such workflow exists.
 */
export function getDefinedWorkflow(workflowId: string): unknown | undefined {
  if (!definedWorkflows.has(workflowId) && !isWorkflowBeingDefined()) {
    loadWorkflowFromManifest(workflowId)
    if (!definedWorkflows.has(workflowId)) {
      loadDeferredFilesOnce(workflowId)
    }
  }
  return definedWorkflows.get(workflowId)
}
