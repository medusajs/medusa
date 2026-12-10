import { Engine } from "@medusajs/workflow-engine"
import { RunSubscriptions } from "../events/run-subscriptions"

describe("RunSubscriptions", () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("drops the callbacks of a finished run whose ids contain colons", async () => {
    const findRun = jest.fn(async () => ({ status: "succeeded" }))
    const engine = { on: () => {}, findRun } as unknown as Engine
    const subscriptions = new RunSubscriptions(engine, console)
    const key = { workflowId: "plugin:workflow", transactionId: "a:b" }
    const callbacks = { onFinish: () => {} }
    subscriptions.addCallbacks(key, callbacks)

    await jest.advanceTimersByTimeAsync(2 * 60_000)

    expect(findRun).toHaveBeenCalledWith("plugin:workflow", "a:b")
    subscriptions.removeCallbacks(key, callbacks)
    subscriptions.stop()
  })
})
