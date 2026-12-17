import { WakeMessage } from "./notifier"

/** How long extra wakes from one instance wait behind the one just sent. */
export const WAKE_COALESCE_MS = 50

/**
 * Sends the first wake immediately and at most one more when the window ends,
 * keeping the latest wake that arrived in between.
 */
export function createWakeWindow(
  deliver: (message: WakeMessage) => Promise<unknown> | unknown,
  windowMs = WAKE_COALESCE_MS
) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: WakeMessage | undefined

  const flushPending = () => {
    timer = undefined
    const next = pending
    pending = undefined
    if (next) {
      void Promise.resolve(deliver(next)).catch(() => undefined)
    }
  }

  return {
    async send(message: WakeMessage) {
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

/**
 * One wake window per target, so a burst of wakes for one target does not
 * swallow another target's wake.
 */
export function createWakeWindows(
  deliver: (message: WakeMessage) => Promise<unknown> | unknown,
  windowMs = WAKE_COALESCE_MS
) {
  const windows = new Map<
    string | undefined,
    ReturnType<typeof createWakeWindow>
  >()
  return {
    send(message: WakeMessage) {
      let window = windows.get(message.target)
      if (!window) {
        window = createWakeWindow(deliver, windowMs)
        windows.set(message.target, window)
      }
      return window.send(message)
    },
  }
}
