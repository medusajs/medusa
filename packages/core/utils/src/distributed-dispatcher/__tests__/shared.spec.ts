import { acquireShared } from ".."

describe("acquireShared", () => {
  it("creates one value per key and closes it after the last release", async () => {
    const create = jest.fn(() => ({}))
    const close = jest.fn()

    const first = acquireShared("a", create, close)
    const second = acquireShared("a", create, close)
    const other = acquireShared("b", create, close)

    expect(first.value).toBe(second.value)
    expect(other.value).not.toBe(first.value)
    expect(create).toHaveBeenCalledTimes(2)

    await first.release()
    await first.release()
    expect(close).not.toHaveBeenCalled()
    await second.release()
    expect(close).toHaveBeenCalledWith(first.value)

    const again = acquireShared("a", create, close)
    expect(again.value).not.toBe(first.value)
    await again.release()
    await other.release()
  })
})
