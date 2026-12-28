import { Durability, WorkflowDefinition, WorkflowOptions } from "./types"

const DURABILITY_RANK: Record<Durability, number> = {
  none: 0,
  summary: 1,
  full: 2,
}

/**
 * Raises the durability to what the workflow options need. Options never
 * lower it, but with an explicit `none` there is nothing to retain, so
 * `retentionTimeMs` does not raise it.
 */
export function raiseDurability(
  base: Durability,
  options: Partial<WorkflowOptions>
): Durability {
  let durability = base
  const raise = (to: Durability) => {
    if (DURABILITY_RANK[to] > DURABILITY_RANK[durability]) {
      durability = to
    }
  }
  if (options.durability) {
    raise(options.durability)
  }
  if (options.timeoutMs) {
    raise("full")
  }
  if (
    options.idempotent ||
    options.store ||
    (options.retentionTimeMs && options.durability !== "none")
  ) {
    raise("summary")
  }
  return durability
}

/**
 * Raises the durability to what the options need. Stored runs that define
 * compensation handlers also get `full` durability, so crash recovery can roll
 * completed steps back instead of failing without compensation, unless
 * `summary` was requested explicitly.
 */
export function durabilityFor(
  base: Durability,
  options: Partial<WorkflowOptions>,
  steps: ReadonlyArray<{ compensate?: unknown }>
): Durability {
  const durability = raiseDurability(base, options)
  if (
    durability === "summary" &&
    options.durability !== "summary" &&
    steps.some((step) => !!step.compensate)
  ) {
    return "full"
  }
  return durability
}

/**
 * Steps that wait, retry later or time out need every step stored.
 */
export function resolveDurability(definition: WorkflowDefinition): Durability {
  const stepsNeedFull = definition.steps.some(
    (step) =>
      step.options.async ||
      step.options.nested ||
      step.options.retryIntervalMs ||
      step.options.timeoutMs ||
      step.options.autoRetry === false
  )
  return durabilityFor(
    stepsNeedFull ? "full" : "none",
    definition.options,
    definition.steps
  )
}
