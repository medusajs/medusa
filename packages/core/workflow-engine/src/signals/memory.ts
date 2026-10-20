import { EventEmitter } from "node:events"
import { Notifier, NotifierMessage } from "./notifier"
import { createWakeWindow } from "./wake-window"

/**
 * Delivers messages to every engine in this process that shares it. Wakes are
 * coalesced and only one owner holds the claim, matching the Redis notifier.
 */
export function createMemoryNotifier(): Notifier {
  const emitter = new EventEmitter()
  emitter.setMaxListeners(0)
  let wakeOwner: string | undefined
  let wakeUntil = 0
  const wakes = createWakeWindow((message) => {
    setImmediate(() => emitter.emit("message", message))
  })

  return {
    async publish(message: NotifierMessage) {
      if (message.type === "wake") {
        await wakes.send(message)
        return
      }
      setImmediate(() => emitter.emit("message", message))
    },
    async subscribe(listener) {
      emitter.on("message", listener)
      return () => {
        emitter.off("message", listener)
      }
    },
    async claimWake(owner, ttlMs) {
      const now = Date.now()
      if (!wakeOwner || wakeUntil <= now || wakeOwner === owner) {
        wakeOwner = owner
        wakeUntil = now + ttlMs
        return true
      }
      return false
    },
    async releaseWake(owner) {
      if (wakeOwner === owner) {
        wakeOwner = undefined
        wakeUntil = 0
      }
    },
  }
}
