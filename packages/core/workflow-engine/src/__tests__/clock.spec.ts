import { Clock, sleep } from "../runtime/clock"

describe("sleep", () => {
  it("resolves at once for a signal that is already aborted", async () => {
    const clock: Clock = {
      now: () => 0,
      setTimeout: () => undefined,
      clearTimeout: () => undefined,
    }
    const controller = new AbortController()
    controller.abort()

    const resolved = await Promise.race([
      sleep(clock, 60_000, controller.signal).then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), 50)),
    ])

    expect(resolved).toBe(true)
  })
})
