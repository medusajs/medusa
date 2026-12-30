import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  isScrollSpyLocked,
  isScrollSpyNavigation,
  lockScrollSpy,
  markScrollSpyNavigation,
  scheduleScrollSpyUpdate,
} from "../scroll-spy-lock"

describe("lockScrollSpy", () => {
  test("locks until released", () => {
    expect(isScrollSpyLocked()).toBe(false)
    const release = lockScrollSpy()
    expect(isScrollSpyLocked()).toBe(true)
    release()
    expect(isScrollSpyLocked()).toBe(false)
  })

  test("stays locked until all locks are released", () => {
    const releaseFirst = lockScrollSpy()
    const releaseSecond = lockScrollSpy()
    releaseFirst()
    releaseFirst()
    expect(isScrollSpyLocked()).toBe(true)
    releaseSecond()
    expect(isScrollSpyLocked()).toBe(false)
  })
})

describe("isScrollSpyNavigation", () => {
  test("returns true only once for the marked path", () => {
    markScrollSpyNavigation("/store/carts")
    expect(isScrollSpyNavigation("/store/orders")).toBe(false)
    expect(isScrollSpyNavigation("/store/carts")).toBe(true)
    expect(isScrollSpyNavigation("/store/carts")).toBe(false)
  })
})

describe("scheduleScrollSpyUpdate", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test("applies only the last update once scrolling settles", () => {
    const first = vi.fn()
    const second = vi.fn()
    scheduleScrollSpyUpdate(first)
    vi.advanceTimersByTime(100)
    scheduleScrollSpyUpdate(second)
    vi.advanceTimersByTime(100)
    expect(second).not.toHaveBeenCalled()

    vi.advanceTimersByTime(20)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
  })
})
