import { StepAction, StepContext } from "../definition/types"
import { RunRecord } from "../store/store"

export interface StepInvocation {
  action: StepAction
  ctx: StepContext
}

export interface RunInvocation {
  run: RunRecord
  locals: Record<string, unknown>
}

/**
 * Optional behaviour plugged into an engine. Hooks run in registration order;
 * `around*` hooks nest, the first registered being the outermost.
 */
export interface EngineExtension {
  name: string
  /**
   * Wraps every handler call, invoke and compensate.
   */
  aroundStep?<T>(invocation: StepInvocation, next: () => Promise<T>): Promise<T>
  /**
   * Wraps one execution segment of a run, from start or resume until it
   * finishes or waits.
   */
  aroundRun?<T>(invocation: RunInvocation, next: () => Promise<T>): Promise<T>
  /**
   * Supplies process-local values for a run that was started elsewhere or
   * whose locals are gone.
   */
  resolveLocals?(run: RunRecord): Record<string, unknown> | undefined
  /**
   * Runs before the caller that drove the run gets its result.
   */
  onRunFinished?(
    run: RunRecord,
    locals: Record<string, unknown>
  ): void | Promise<void>
}

export function composeAround<I>(
  extensions: EngineExtension[],
  hook: "aroundStep" | "aroundRun",
  invocation: I
): <T>(fn: () => Promise<T>) => Promise<T> {
  const wrappers = extensions.filter((extension) => extension[hook])
  return <T>(fn: () => Promise<T>) => {
    const call = (index: number): Promise<T> => {
      if (index === wrappers.length) {
        return fn()
      }
      return (wrappers[index][hook] as any)(invocation, () => call(index + 1))
    }
    return call(0)
  }
}
