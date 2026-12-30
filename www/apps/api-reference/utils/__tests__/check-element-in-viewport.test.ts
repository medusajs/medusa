import { afterEach, describe, expect, test, vi } from "vitest"
import checkElementInViewport from "../check-element-in-viewport"

const createElement = (top: number, height: number) => {
  const element = document.createElement("div")
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    top,
    height,
    bottom: top + height,
  } as DOMRect)

  return element
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("checkElementInViewport", () => {
  test.each([
    ["fully visible", 100, 100, true],
    ["half above the viewport", -50, 100, false],
    ["half below the viewport", 950, 100, false],
    ["fully below the viewport", 1200, 100, false],
  ])("checks an element that's %s", (_, top, height, expected) => {
    vi.stubGlobal("innerHeight", 1000)
    expect(checkElementInViewport(createElement(top, height))).toBe(expected)
  })

  test.each([
    ["above", -50],
    ["below", 950],
  ])("uses the percentage for an element half %s", (_, top) => {
    vi.stubGlobal("innerHeight", 1000)
    const element = createElement(top, 100)
    expect(checkElementInViewport(element, 50)).toBe(true)
    expect(checkElementInViewport(element, 51)).toBe(false)
  })
})
