import { NotifierMessage } from "./notifier"

/** How long extra wakes from one instance wait behind the one just sent. */
export const WAKE_COALESCE_MS = 50

/**
 * Sends the first wake immediately and at most one more when the window ends,
 * keeping the latest wake that arrived in between.
 */
export function createWakeWindow(
  deliver: (message: NotifierMessage) => Promise<unknown> | unknown,
  windowMs = WAKE_COALESCE_MS
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: NotifierMessage | undefined

  const flushPending = () => {
    timer = undefined
    const next = pending
    pending = undefined
    if (next) {
      void Promise.resolve(deliver(next)).catch(() => undefined)
    }
  }

  return {
    async send(message: NotifierMessage) {
      if (timer) {
        pending = message
        return
      }
      await deliver(message)
      timer = setTimeout(flushPending, windowMs)
      timer.unref?.()
    },
  }
}
