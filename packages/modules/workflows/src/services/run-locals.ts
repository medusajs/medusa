import type { MedusaContainer } from "@medusajs/framework/types"
import type { RunScope } from "@medusajs/workflow-engine"
import { contextualizeContainer } from "../middleware/medusa-context"
import { RunKey, runKey } from "../utils/run-key"

export type RunLocalValues = { container?: MedusaContainer }

/**
 * Process-local values of runs: the container their steps resolve from,
 * wrapped so module services receive the workflow's context. A run keeps the
 * container it was started with only while the engine holds its locals; once
 * it parks and the engine drops them, it continues with the shared container
 * or the one a step completion call passes, wherever it continues.
 */
export class RunLocals {
  // The locals of runs this process is driving, which the engine holds by
  // reference, so a step completion call can hand the run its container.
  #driving = new Map<string, RunLocalValues>()
  // Containers passed to step completion calls in progress.
  #stepCallContainers = new Map<string, unknown>()
  // The context is read from the current scope on each call, so one wrapper
  // serves every run.
  #shared?: MedusaContainer

  constructor(
    sharedContainer: unknown,
    private readonly currentScope: () => RunScope | undefined
  ) {
    this.#shared = this.#contextualize(sharedContainer)
  }

  /**
   * The locals of a run the engine holds none for: the container of a step
   * completion call in progress, or the shared container.
   */
  resolve(key: RunKey): RunLocalValues {
    return this.of(this.#stepCallContainers.get(runKey(key)))
  }

  /**
   * Locals with the given container, or the shared one.
   */
  of(container?: unknown): RunLocalValues {
    const wrapped = container ? this.#contextualize(container) : this.#shared
    return wrapped ? { container: wrapped } : {}
  }

  /**
   * Wraps the engine driving a run with the given locals.
   */
  async drive<T>(
    key: RunKey,
    locals: RunLocalValues,
    fn: () => Promise<T>
  ): Promise<T> {
    const id = runKey(key)
    const stepCallContainer = this.#stepCallContainers.get(id)
    if (stepCallContainer) {
      Object.assign(locals, this.of(stepCallContainer))
    }
    this.#driving.set(id, locals)
    try {
      return await fn()
    } finally {
      if (this.#driving.get(id) === locals) {
        this.#driving.delete(id)
      }
    }
  }

  /**
   * Continues the run with the container a step completion call passed, as
   * `run` does with its container.
   */
  async withStepCallContainer<T>(
    key: RunKey,
    container: unknown,
    fn: () => Promise<T>
  ): Promise<T> {
    if (!container) {
      return await fn()
    }
    const id = runKey(key)
    const driving = this.#driving.get(id)
    if (driving) {
      Object.assign(driving, this.of(container))
    }
    this.#stepCallContainers.set(id, container)
    try {
      return await fn()
    } finally {
      if (this.#stepCallContainers.get(id) === container) {
        this.#stepCallContainers.delete(id)
      }
    }
  }

  clear() {
    this.#driving.clear()
    this.#stepCallContainers.clear()
  }

  #contextualize(container: unknown) {
    if (!container) {
      return undefined
    }
    return contextualizeContainer(
      container as MedusaContainer,
      this.currentScope
    )
  }
}
