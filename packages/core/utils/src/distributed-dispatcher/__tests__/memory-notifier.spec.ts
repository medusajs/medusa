import { setTimeout as wait } from "timers/promises"
import { createMemoryNotifier, WakeMessage } from ".."

describe("memory notifier targets", () => {
  it("delivers a wake only to subscribers of its target", async () => {
    const notifier = createMemoryNotifier()
    const workflows: WakeMessage[] = []
    const events: WakeMessage[] = []
    await notifier.subscribe((message) => workflows.push(message))
    await notifier.subscribe((message) => events.push(message), {
      target: "events",
    })

    await notifier.publish({ type: "wake", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", target: "events" })
    await wait(20)

    expect(workflows).toEqual([{ type: "wake", origin: "a" }])
    expect(events).toEqual([{ type: "wake", origin: "a", target: "events" }])
  })

  it("does not let one target's burst swallow another target's wake", async () => {
    const notifier = createMemoryNotifier()
    const events: WakeMessage[] = []
    await notifier.subscribe((message) => events.push(message), {
      target: "events",
    })

    await notifier.publish({ type: "wake", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", target: "events" })
    await wait(20)

    expect(events).toHaveLength(1)
  })

  it("keeps one claim per target", async () => {
    const notifier = createMemoryNotifier()

    expect(await notifier.claimWake("a", 1_000)).toBe(true)
    expect(await notifier.claimWake("b", 1_000, "events")).toBe(true)
    expect(await notifier.claimWake("b", 1_000)).toBe(false)
    await notifier.releaseWake("b", "events")
    expect(await notifier.claimWake("c", 1_000, "events")).toBe(true)
  })

  it("does not deliver wakes to a subscriber that asked for none", async () => {
    const notifier = createMemoryNotifier<{ type: "event"; origin: string }>()
    const received: Array<{ type: string }> = []
    await notifier.subscribe((message) => received.push(message), {
      wake: false,
    })

    await notifier.publish({ type: "wake", origin: "a" })
    await notifier.publish({ type: "event", origin: "a" })
    await wait(20)

    expect(received).toEqual([{ type: "event", origin: "a" }])
  })

  it("delivers only wakes to a subscriber that asked for no events", async () => {
    const notifier = createMemoryNotifier<{ type: "event"; origin: string }>()
    const received: Array<{ type: string }> = []
    await notifier.subscribe((message) => received.push(message), {
      target: "events",
      events: false,
    })

    await notifier.publish({ type: "event", origin: "a" })
    await notifier.publish({ type: "wake", origin: "a", target: "events" })
    await wait(20)

    expect(received).toEqual([{ type: "wake", origin: "a", target: "events" }])
  })
})
