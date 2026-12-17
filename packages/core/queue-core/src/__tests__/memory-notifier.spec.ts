import { setTimeout as wait } from "timers/promises"
import { createMemoryNotifier, WakeMessage } from ".."

describe("memory notifier queues", () => {
  it("delivers a wake only to subscribers of its queue", async () => {
    const notifier = createMemoryNotifier()
    const workflows: WakeMessage[] = []
    const events: WakeMessage[] = []
    await notifier.subscribe((message) => workflows.push(message))
    await notifier.subscribe((message) => events.push(message), {
      queue: "events",
    })

    await notifier.publish({ type: "wake", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", queue: "events" })
    await wait(20)

    expect(workflows).toEqual([{ type: "wake", origin: "a" }])
    expect(events).toEqual([{ type: "wake", origin: "a", queue: "events" }])
  })

  it("does not let one queue's burst swallow another queue's wake", async () => {
    const notifier = createMemoryNotifier()
    const events: WakeMessage[] = []
    await notifier.subscribe((message) => events.push(message), {
      queue: "events",
    })

    await notifier.publish({ type: "wake", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", queue: "events" })
    await wait(20)

    expect(events).toHaveLength(1)
  })

  it("keeps one claim per queue", async () => {
    const notifier = createMemoryNotifier()

    expect(await notifier.claimWake("a", 1_000)).toBe(true)
    expect(await notifier.claimWake("b", 1_000, "events")).toBe(true)
    expect(await notifier.claimWake("b", 1_000)).toBe(false)
    await notifier.releaseWake("b", "events")
    expect(await notifier.claimWake("c", 1_000, "events")).toBe(true)
  })
})
