import { setTimeout as sleep } from "timers/promises"

export class WaitTimeoutError extends Error {
  constructor(description: string, timeoutMs: number, last: unknown) {
    super(
      `Timed out after ${timeoutMs}ms waiting for ${description}. Last value: ${safeJson(
        last
      )}`
    )
    this.name = "WaitTimeoutError"
  }
}

function safeJson(value: unknown) {
  try {
    const text = JSON.stringify(value)
    return text && text.length > 2_000 ? `${text.slice(0, 2_000)}...` : text
  } catch {
    return String(value)
  }
}

/**
 * Polls `probe` until `done` accepts its value. Scenarios wait on state, never
 * on fixed sleeps.
 */
export async function waitFor<T>(
  description: string,
  probe: () => Promise<T>,
  done: (value: T) => boolean = (value) => !!value,
  { timeoutMs = 20_000, intervalMs = 50 } = {}
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let last: T | undefined
  for (;;) {
    try {
      last = await probe()
      if (done(last)) {
        return last
      }
    } catch (error) {
      last = { probeError: (error as Error)?.message } as T
    }
    if (Date.now() > deadline) {
      throw new WaitTimeoutError(description, timeoutMs, last)
    }
    await sleep(intervalMs)
  }
}

/**
 * Keeps checking that `probe` stays accepted for `forMs`: for asserting that
 * something does not happen.
 */
export async function holds<T>(
  description: string,
  probe: () => Promise<T>,
  ok: (value: T) => boolean,
  { forMs = 2_000, intervalMs = 100 } = {}
) {
  const deadline = Date.now() + forMs
  while (Date.now() < deadline) {
    const value = await probe()
    if (!ok(value)) {
      throw new Error(
        `Expected ${description} to hold for ${forMs}ms, but got ${safeJson(value)}`
      )
    }
    await sleep(intervalMs)
  }
}
