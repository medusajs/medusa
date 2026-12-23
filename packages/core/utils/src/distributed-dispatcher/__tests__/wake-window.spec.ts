import { createWakeWindows } from "../signals/wake-window"

describe("createWakeWindows", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("coalesces wakes per target and drops a window once it closes", async () => {
    const delivered: Array<string | undefined> = []
    const windows = createWakeWindows((message) => {
      delivered.push(message.target)
    }, 50)

    await windows.send({ type: "wake", origin: "a", target: "x" })
    await windows.send({ type: "wake", origin: "a", target: "x" })
    await windows.send({ type: "wake", origin: "a", target: "x" })
    await windows.send({ type: "wake", origin: "a", target: "y" })
    expect(delivered).toEqual(["x", "y"])
    expect(windows.size).toBe(2)

    jest.advanceTimersByTime(50)
    expect(delivered).toEqual(["x", "y", "x"])
    expect(windows.size).toBe(0)

    await windows.send({ type: "wake", origin: "a", target: "x" })
    expect(delivered).toEqual(["x", "y", "x", "x"])
    expect(windows.size).toBe(1)
  })
})
