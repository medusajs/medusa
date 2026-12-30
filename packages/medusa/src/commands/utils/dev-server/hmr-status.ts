export type HmrStatusState = "ready" | "reloading" | "error"

export interface HmrErrorInfo {
  message: string
  file?: string
}

export interface HmrStatusSnapshot {
  status: HmrStatusState
  generation: number
  lastReloadMs: number | null
  lastReloadAt: string | null
  lastError: HmrErrorInfo | null
  warnings: string[]
}

const MAX_WARNINGS = 5

/**
 * Tracks the latest backend HMR state in O(1) memory so dev tooling and agents
 * can query readiness, reload generation, warnings, and errors on demand via
 * `GET /__hmr` without parsing terminal logs.
 */
export class HmrStatusTracker {
  #status: HmrStatusState = "ready"
  #generation = 0
  #lastReloadMs: number | null = null
  #lastReloadAt: string | null = null
  #lastError: HmrErrorInfo | null = null
  #warnings: string[] = []
  #reloadStartedAt: number | null = null

  beginReload(): void {
    this.#status = "reloading"
    this.#warnings = []
    this.#reloadStartedAt = performance.now()
  }

  addWarning(warning: string): void {
    if (
      this.#warnings.length < MAX_WARNINGS &&
      !this.#warnings.includes(warning)
    ) {
      this.#warnings.push(warning)
    }
  }

  finishSuccess(): void {
    this.#status = "ready"
    this.#generation += 1
    this.#lastReloadMs = this.#computeDurationMs()
    this.#lastReloadAt = new Date().toISOString()
    this.#lastError = null
    this.#reloadStartedAt = null
  }

  finishError(error: unknown, file?: string): void {
    this.#status = "error"
    this.#generation += 1
    this.#lastReloadMs = this.#computeDurationMs()
    this.#lastReloadAt = new Date().toISOString()
    const message =
      error instanceof Error ? error.message : String(error ?? "Unknown error")
    this.#lastError = file ? { message, file } : { message }
    this.#reloadStartedAt = null
  }

  getSnapshot(): HmrStatusSnapshot {
    return {
      status: this.#status,
      generation: this.#generation,
      lastReloadMs: this.#lastReloadMs,
      lastReloadAt: this.#lastReloadAt,
      lastError: this.#lastError ? { ...this.#lastError } : null,
      warnings: [...this.#warnings],
    }
  }

  reset(): void {
    this.#status = "ready"
    this.#generation = 0
    this.#lastReloadMs = null
    this.#lastReloadAt = null
    this.#lastError = null
    this.#warnings = []
    this.#reloadStartedAt = null
  }

  #computeDurationMs(): number | null {
    if (this.#reloadStartedAt === null) {
      return null
    }
    return Number((performance.now() - this.#reloadStartedAt).toFixed(2))
  }
}

export const hmrStatusTracker = new HmrStatusTracker()
