import {
  CompensateHandler,
  ResultContext,
  StepContext,
  StepNode,
  StepOptions,
  StepResult,
  WorkflowDefinition,
  WorkflowOptions,
} from "./types"

export interface StepSpec {
  id: string
  dependsOn?: string[]
  /**
   * Returns the step's output, or `stepOutput()`, `skipStep()` or `waitStep()`.
   */
  invoke: (ctx: StepContext) => unknown
  compensate?: CompensateHandler
  options?: StepOptions
}

/**
 * Programmatic way to build a definition. A step without `dependsOn` depends
 * on the step declared before it; pass `[]` for a root step.
 */
export function defineWorkflow(spec: {
  id: string
  steps: StepSpec[]
  options?: WorkflowOptions
  result?: (ctx: ResultContext) => unknown
}): WorkflowDefinition {
  const steps: StepNode[] = spec.steps.map((step, index) => ({
    id: step.id,
    dependsOn:
      step.dependsOn ?? (index === 0 ? [] : [spec.steps[index - 1].id]),
    invoke: async (ctx) => toStepResult(await step.invoke(ctx)),
    compensate: step.compensate,
    options: step.options ?? {},
  }))

  return {
    id: spec.id,
    steps,
    options: spec.options ?? {},
    result: spec.result,
  }
}

// Results made by `stepOutput`, `skipStep` and `waitStep`. Membership, not shape, makes a
// returned value a control result, so a step can return any domain data.
const controlResults = new WeakSet<StepResult>()

function control<T extends StepResult>(result: T): T {
  controlResults.add(result)
  return result
}

/**
 * Completes the step with an output and, when it differs, the input its
 * compensation receives.
 */
export function stepOutput(value: unknown, compensateInput: unknown = value) {
  return control({ kind: "output", output: value, compensateInput })
}

export function skipStep() {
  return control({ kind: "skip" })
}

/**
 * Leaves the step waiting for an external completion.
 */
export function waitStep() {
  return control({ kind: "wait" })
}

function toStepResult(value: unknown): StepResult {
  if (
    value &&
    typeof value === "object" &&
    controlResults.has(value as StepResult)
  ) {
    return value as StepResult
  }
  return { kind: "output", output: value, compensateInput: value }
}
