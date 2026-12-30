import { OwnedStepRef } from "../store/store"
import { InvokeOutcome } from "./step-invoker"

export interface AsyncHandler {
  controller: AbortController
  /**
   * Resolves with the handler's outcome when it returned, before the outcome
   * is written.
   */
  returned: Promise<InvokeOutcome | undefined>
}

interface AsyncAttempt {
  ref: OwnedStepRef
  handler?: AsyncHandler
}

const attemptKey = (stepId: string, attempt: number) => `${stepId}:${attempt}`

/**
 * Async step attempts this instance owns, by run: claimed before their
 * handler starts, then running it. They outlive the executor that launched
 * them. A waiting step this instance owns that is not listed lost its handler
 * and is recovered (`Store.recoverUnstartedSteps`).
 */
export class AsyncAttempts {
  #byRun = new Map<string, Map<string, AsyncAttempt>>()

  claim(ref: OwnedStepRef) {
    const attempts = this.#byRun.get(ref.runId) ?? new Map()
    attempts.set(attemptKey(ref.stepId, ref.attempt), { ref })
    this.#byRun.set(ref.runId, attempts)
  }

  /**
   * Records the handler of a claimed attempt.
   */
  start(ref: OwnedStepRef, handler: AsyncHandler) {
    const attempts = this.#byRun.get(ref.runId) ?? new Map()
    attempts.set(attemptKey(ref.stepId, ref.attempt), { ref, handler })
    this.#byRun.set(ref.runId, attempts)
  }

  release(ref: OwnedStepRef) {
    const attempts = this.#byRun.get(ref.runId)
    attempts?.delete(attemptKey(ref.stepId, ref.attempt))
    if (attempts && !attempts.size) {
      this.#byRun.delete(ref.runId)
    }
  }

  handler(
    runId: string,
    stepId: string,
    attempt: number
  ): AsyncHandler | undefined {
    return this.#byRun.get(runId)?.get(attemptKey(stepId, attempt))?.handler
  }

  /**
   * Whether a handler of the run runs in this process.
   */
  runs(runId: string): boolean {
    for (const attempt of this.#byRun.get(runId)?.values() ?? []) {
      if (attempt.handler) {
        return true
      }
    }
    return false
  }

  abort(runId: string) {
    for (const attempt of this.#byRun.get(runId)?.values() ?? []) {
      attempt.handler?.controller.abort()
    }
  }

  owned(): OwnedStepRef[] {
    const refs: OwnedStepRef[] = []
    for (const attempts of this.#byRun.values()) {
      for (const attempt of attempts.values()) {
        refs.push(attempt.ref)
      }
    }
    return refs
  }
}
