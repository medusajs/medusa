import { StepContext, StepOptions, StepResult } from "../definition/types"
import {
  NonRetryableError,
  RunTimeoutError,
  StepOutputNotSerializableError,
  StepOutputTooLargeError,
  StepTimeoutError,
} from "../errors"
import { serializedSize, serializeError } from "../serialization/serializer"
import { StepOutcome } from "../store/store"
import { Clock } from "./clock"

export type InvokeOutcome =
  | StepResult
  | {
      kind: "failure"
      error: unknown
      permanent: boolean
      timedOut?: boolean
      partial?: { output: unknown; compensateInput: unknown }
      /**
       * For a handler still running when its step or run timed out: what it
       * returns, once it does.
       */
      late?: Promise<StepResult | undefined>
    }

export interface InvokeRequest {
  ctx: StepContext
  timeoutMs?: number
  clock: Clock
  call: (fn: () => Promise<unknown>) => Promise<unknown>
  handler: (ctx: StepContext) => Promise<unknown>
  controller: AbortController
  /**
   * Set when the run itself timed out while this step was running.
   */
  runTimedOut: () => RunTimeoutError | undefined
}

/**
 * Calls a handler once. A step timeout or run timeout aborts the signal and
 * settles immediately even if the handler ignores the abort signal, with
 * `late` for what the handler returns.
 */
export async function invokeOnce(
  request: InvokeRequest
): Promise<InvokeOutcome> {
  const { ctx, timeoutMs, controller, clock } = request
  const startedAt = clock.now()
  const cleanup: Array<() => void> = []
  let stepTimedOut = false

  const timedOut = () =>
    !!timeoutMs && (stepTimedOut || clock.now() - startedAt > timeoutMs)

  const stepTimeout = (
    result?: StepResult,
    late?: Promise<StepResult | undefined>
  ): InvokeOutcome => ({
    kind: "failure",
    error: new StepTimeoutError(ctx.stepId, timeoutMs!),
    permanent: true,
    timedOut: true,
    partial:
      result?.kind === "output"
        ? { output: result.output, compensateInput: result.compensateInput }
        : undefined,
    late,
  })

  const failed = (error: unknown): InvokeOutcome => {
    const runTimeout = request.runTimedOut()
    if (runTimeout) {
      return { kind: "failure", error: runTimeout, permanent: true }
    }
    // A handler that honours the aborted signal rejects; the step still timed
    // out.
    if (timedOut()) {
      return stepTimeout()
    }
    if (isNonRetryable(error)) {
      const compensateInput = error.compensateInput
      return {
        kind: "failure",
        error,
        permanent: true,
        partial:
          compensateInput !== undefined
            ? { output: undefined, compensateInput }
            : undefined,
      }
    }
    return { kind: "failure", error, permanent: false }
  }

  const handlerPromise = Promise.resolve().then(() =>
    request.call(() => request.handler(ctx))
  )
  handlerPromise.catch(() => undefined)
  const late = handlerPromise.then(
    (result) => normalizeResult(result as StepResult | undefined),
    () => undefined
  )

  const racers: Promise<InvokeOutcome>[] = [
    handlerPromise.then((result) => {
      const raw = result as StepResult | undefined
      return timedOut() ? stepTimeout(raw) : normalizeResult(raw)
    }, failed),
  ]

  if (timeoutMs) {
    racers.push(
      new Promise((resolve) => {
        const timer = clock.setTimeout(() => {
          stepTimedOut = true
          controller.abort()
          resolve(stepTimeout(undefined, late))
        }, timeoutMs)
        cleanup.push(() => clock.clearTimeout(timer))
      })
    )
  }

  racers.push(
    new Promise((resolve) => {
      const checkRunTimeout = () => {
        const error = request.runTimedOut()
        if (error) {
          resolve({ kind: "failure", error, permanent: true, late })
        }
      }
      if (controller.signal.aborted) {
        checkRunTimeout()
        return
      }
      controller.signal.addEventListener("abort", checkRunTimeout, {
        once: true,
      })
      cleanup.push(() =>
        controller.signal.removeEventListener("abort", checkRunTimeout)
      )
    })
  )

  try {
    return await Promise.race(racers)
  } finally {
    cleanup.forEach((fn) => fn())
  }
}

/**
 * Errors from other packages opt in with `nonRetryable: true` and an optional
 * `compensateInput`, without depending on this package.
 */
export function isNonRetryable(
  error: unknown
): error is { compensateInput?: unknown } {
  return (
    error instanceof NonRetryableError ||
    (!!error &&
      typeof error === "object" &&
      (error as any).nonRetryable === true)
  )
}

function normalizeResult(result: StepResult | undefined): StepResult {
  if (!result || typeof result !== "object" || !("kind" in result)) {
    return { kind: "output", output: result, compensateInput: result }
  }
  return result
}

/**
 * Why a stored run cannot keep a step's output, if it cannot.
 */
export function unstorableOutput(
  stepId: string,
  outcome: { output: unknown; compensateInput: unknown },
  maxBytes: number
): Error | undefined {
  const values =
    outcome.output === outcome.compensateInput
      ? [outcome.output]
      : [outcome.output, outcome.compensateInput]
  for (const value of values) {
    const size = serializedSize(value)
    if (size instanceof Error) {
      return new StepOutputNotSerializableError(stepId, size)
    }
    if (size > maxBytes) {
      return new StepOutputTooLargeError(stepId, size, maxBytes)
    }
  }
  return undefined
}

/**
 * The completion an async handler's outcome stores, if any.
 */
export function backgroundOutcome(
  options: Pick<StepOptions, "nested">,
  outcome: InvokeOutcome
): StepOutcome | undefined {
  switch (outcome.kind) {
    case "wait":
      return undefined
    case "output":
      // A step that hosts a child run is completed by the child.
      return options.nested
        ? undefined
        : {
            kind: "output",
            output: outcome.output,
            compensateInput: outcome.compensateInput,
          }
    case "skip":
      // A false condition skips the step before any child run starts.
      return { kind: "skip" }
    case "failure":
      return {
        kind: "failure",
        error: serializeError(outcome.error),
        permanent: outcome.permanent,
        timedOut: outcome.timedOut,
      }
  }
}
