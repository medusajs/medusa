const workflows = new Map<
  string,
  { id: string; handlers_: Map<string, unknown> }
>()

/** Replaces the framework's workflow manager in tests. */
export const WorkflowManager = {
  getWorkflow: (id: string) => workflows.get(id),
}

/** Register workflows by their ID, with the IDs of the steps that they run. */
export function registerWorkflows(steps: Record<string, string[]>) {
  workflows.clear()
  Object.entries(steps).forEach(([id, stepIds]) =>
    workflows.set(id, {
      id,
      handlers_: new Map(stepIds.map((stepId) => [stepId, {}])),
    })
  )
}
