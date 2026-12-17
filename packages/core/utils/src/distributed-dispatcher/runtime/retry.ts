export interface RetryPolicy {
  /**
   * The delay after the first failed attempt. It doubles with every attempt.
   */
  baseDelayMs: number
  maxDelayMs: number
  /**
   * Failed attempts after which an item is dead.
   */
  maxAttempts: number
}

/**
 * The delay before the next attempt of an item that already failed
 * `failedAttempts` times before this failure. Matches `backoffSql`.
 */
export function retryDelayMs(
  policy: Pick<RetryPolicy, "baseDelayMs" | "maxDelayMs">,
  failedAttempts: number
) {
  return Math.min(
    policy.baseDelayMs * 2 ** Math.min(failedAttempts, 40),
    policy.maxDelayMs
  )
}
