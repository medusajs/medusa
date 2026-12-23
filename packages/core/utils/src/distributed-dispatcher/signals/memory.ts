import { EventEmitter } from "node:events"
import { Notifier, WakeMessage } from "./notifier"
import { createWakeWindows } from "./wake-window"

/**
 * Delivers messages to every subscriber in this process that shares it. Wakes
 * are coalesced and only one owner holds a target's claim, matching the Redis
 * notifier.
 */
export function createMemoryNotifier<
  Event extends { type: string } = never,
>(): Notifier<Event> {
  const emitter = new EventEmitter()
  emitter.setMaxListeners(0)
  const claims = new Map<string | undefined, { owner: string; until: number }>()
  const wakes = createWakeWindows((message) => {
    setImmediate(() => emitter.emit("message", message))
  })

  return {
    async publish(message) {
      if (message.type === "wake") {
        await wakes.send(message as WakeMessage)
        return
      }
      setImmediate(() => emitter.emit("message", message))
    },
    async subscribe(listener, options) {
      const filtered = (message: WakeMessage | Event) => {
        if (
          message.type === "wake"
            ? options?.wake === false ||
              (message as WakeMessage).target !== options?.target
            : options?.events === false
        ) {
          return
        }
        listener(message)
      }
      emitter.on("message", filtered)
      return () => {
        emitter.off("message", filtered)
      }
    },
    async claimWake(owner, ttlMs, target) {
      const now = Date.now()
      const claim = claims.get(target)
      if (!claim || claim.until <= now || claim.owner === owner) {
        claims.set(target, { owner, until: now + ttlMs })
        return true
      }
      return false
    },
    async releaseWake(owner, target) {
      if (claims.get(target)?.owner === owner) {
        claims.delete(target)
      }
    },
  }
}
