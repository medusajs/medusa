import type { ResultContext, StepContext } from "@medusajs/workflow-engine"
import type { TransformContext } from "../utils/composer/type"
import { resolveValue } from "../utils/composer/helpers/resolve-value"
import type { ConditionBlock } from "./recorder"

/**
 * Key of the per-run memo on the object handed to resolvers. Transforms and
 * `when` conditions are evaluated once per run through it.
 */
export const RUN_MEMO = Symbol.for("medusa.workflow.runMemo")

export type ValueContext = TransformContext & {
  [RUN_MEMO]: Map<string, unknown>
}

/**
 * Builds the object `resolveValue`, transforms and conditions read from.
 * `payload` is the workflow input and `invoke[step]` a step's output.
 */
export function buildValueContext(
  ctx: StepContext | ResultContext
): ValueContext {
  const results = ctx.results
  const invoke = new Proxy({} as ValueContext["invoke"], {
    get(_target, stepId) {
      return typeof stepId === "string" ? results.get(stepId) : undefined
    },
    has(_target, stepId) {
      return typeof stepId === "string" && results.has(stepId)
    },
    ownKeys() {
      return [...results.keys()]
    },
    getOwnPropertyDescriptor(_target, stepId) {
      return typeof stepId === "string" && results.has(stepId)
        ? { enumerable: true, configurable: true }
        : undefined
    },
  })

  return {
    payload: ctx.input,
    invoke,
    context: ctx.context as ValueContext["context"],
    container: ctx.locals.container as ValueContext["container"],
    [RUN_MEMO]: ctx.memo,
  }
}

export async function resolveInput(input: unknown, values: ValueContext) {
  if (input === undefined) {
    return {}
  }
  return await resolveValue(input, values)
}

/**
 * Evaluates a `when` condition once per block per run, however many steps the
 * block holds.
 */
export async function evaluateCondition(
  block: ConditionBlock,
  values: ValueContext
): Promise<boolean> {
  return memoised(values, `condition:${block.id}`, async () => {
    const input = await resolveValue(block.input, values)
    return !!(await block.condition(input, values))
  })
}

/**
 * Evaluates a value once per run, through the run's stored memo.
 */
async function memoised<T>(
  values: unknown,
  key: string,
  compute: () => Promise<T>
): Promise<T> {
  const memo = (values as Partial<ValueContext> | undefined)?.[RUN_MEMO]
  return memo ? evaluateOnce(memo, key, compute) : compute()
}

const inProcessMemos = new WeakMap<Map<string, unknown>, Map<string, unknown>>()

/**
 * Evaluates a value once per run in this process, without storing it. A run
 * that continues in another process evaluates it again from its stored step
 * results.
 */
export async function memoisedInProcess<T>(
  values: unknown,
  key: string,
  compute: () => Promise<T>
): Promise<T> {
  const runMemo = (values as Partial<ValueContext> | undefined)?.[RUN_MEMO]
  if (!runMemo) {
    return compute()
  }
  let memo = inProcessMemos.get(runMemo)
  if (!memo) {
    memo = new Map()
    inProcessMemos.set(runMemo, memo)
  }
  return evaluateOnce(memo, key, compute)
}

async function evaluateOnce<T>(
  memo: Map<string, unknown>,
  key: string,
  compute: () => Promise<T>
): Promise<T> {
  if (!memo.has(key)) {
    const pending = compute()
    memo.set(key, pending)
    // A failure is not kept, so a retry evaluates again.
    pending.catch(() => {
      if (memo.get(key) === pending) {
        memo.delete(key)
      }
    })
  }
  return (await memo.get(key)) as T
}
