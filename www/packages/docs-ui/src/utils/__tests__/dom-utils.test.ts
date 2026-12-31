import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { checkSidebarItemVisibility } from "../check-sidebar-item-visibility"
import { findNextSibling, findPrevSibling } from "../dom-utils"
import { getScrolledTop } from "../get-scrolled-top"
import { isElmWindow } from "../is-elm-window"
import { isInView } from "../is-in-view"

const setRect = (element: Element, rect: Partial<DOMRect>) => {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect as DOMRect)
}

const getById = (id: string) => document.getElementById(id)!

afterEach(() => {
  document.body.innerHTML = ""
  vi.unstubAllGlobals()
})

describe("siblings", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <h2 id="first"></h2>
      <h2 id="second"></h2>
      <p id="current"></p>
      <p></p>
      <h2 id="third"></h2>
      <h2 id="fourth"></h2>
    `
  })

  it("finds the closest matching siblings", () => {
    expect(findPrevSibling(getById("current"), "h2")).toBe(getById("second"))
    expect(findNextSibling(getById("current"), "h2")).toBe(getById("third"))
  })

  it("returns null when no sibling matches", () => {
    expect(findPrevSibling(getById("current"), "h3")).toBeNull()
    expect(findNextSibling(getById("current"), "h3")).toBeNull()
  })
})

describe("isElmWindow", () => {
  it("only matches the window", () => {
    expect(isElmWindow(window)).toBe(true)
    expect(isElmWindow(document.body)).toBe(false)
    expect(isElmWindow(undefined)).toBe(false)
  })
})

describe("getScrolledTop", () => {
  it("returns the scroll position of the window or element", () => {
    vi.stubGlobal("scrollY", 100)
    const element = document.createElement("div")
    element.scrollTop = 50

    expect(getScrolledTop(window)).toBe(100)
    expect(getScrolledTop(element)).toBe(50)
    expect(getScrolledTop()).toBe(0)
  })
})

describe("isInView", () => {
  beforeEach(() => {
    vi.stubGlobal("innerHeight", 500)
    vi.stubGlobal("innerWidth", 500)
  })

  const inView = { top: 0, left: 0, bottom: 500, right: 500 }

  it.each([
    [inView, true],
    [{ ...inView, top: -1 }, false],
    [{ ...inView, left: -1 }, false],
    [{ ...inView, bottom: 501 }, false],
    [{ ...inView, right: 501 }, false],
  ])("checks an element with the bounds %j", (rect, expected) => {
    const element = document.createElement("div")
    setRect(element, rect)
    expect(isInView(element)).toBe(expected)
  })
})

describe("checkSidebarItemVisibility", () => {
  const setup = (itemRect: Partial<DOMRect>) => {
    document.body.innerHTML = `<div id="sidebar"><a id="item"></a></div>`
    setRect(getById("sidebar"), { top: 100, height: 400 })
    setRect(getById("item"), itemRect)
    return getById("item")
  }

  it.each([
    ["inside the sidebar", { top: 100, height: 400 }, true],
    ["above the sidebar", { top: 99, height: 20 }, false],
    ["below the sidebar", { top: 481, height: 20 }, false],
  ])("checks an item %s", (_, rect, expected) => {
    expect(checkSidebarItemVisibility(setup(rect))).toBe(expected)
  })

  it("moves the sidebar's bounds up by the top margin", () => {
    expect(
      checkSidebarItemVisibility(setup({ top: 60, height: 20 }), false, 50)
    ).toBe(true)
  })

  it.each([
    ["inside the sidebar", { top: 50, bottom: 70 }, true],
    ["above the top margin", { top: 49, bottom: 69 }, false],
    ["below the sidebar", { top: 350, bottom: 370 }, false],
  ])("checks a transitioning item %s", (_, rect, expected) => {
    expect(checkSidebarItemVisibility(setup(rect), true, 50)).toBe(expected)
  })

  it.each([true, false])(
    "returns false without a sidebar when withTransition is %s",
    (withTransition) => {
      const item = document.createElement("a")
      expect(checkSidebarItemVisibility(item, withTransition)).toBe(false)
    }
  )
})
