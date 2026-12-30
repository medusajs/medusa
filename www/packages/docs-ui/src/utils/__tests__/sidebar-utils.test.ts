import { describe, expect, it } from "vitest"
import type { Sidebar } from "types"
import {
  areSidebarItemsEqual,
  findSidebarItem,
  getSidebarItemWithHistory,
  isSidebarItemLink,
} from "../sidebar-utils"

const link = (
  title: string,
  options: Partial<Sidebar.SidebarItemLink> = {}
): Sidebar.SidebarItemLink => ({
  type: "link",
  title,
  path: `/${title.toLowerCase()}`,
  ...options,
})

const category = (
  title: string,
  children: Sidebar.SidebarItem[] = []
): Sidebar.SidebarItemCategory => ({ type: "category", title, children })

const sidebar = (
  sidebar_id: string,
  children: Sidebar.SidebarItem[] = []
): Sidebar.SidebarItemSidebar => ({
  type: "sidebar",
  title: sidebar_id,
  sidebar_id,
  children,
})

const separator: Sidebar.SidebarItem = { type: "separator" }

describe("isSidebarItemLink", () => {
  it.each([
    [link("Cart"), undefined, true],
    [link("Cart", { type: "ref" }), undefined, true],
    [link("Cart", { type: "external" }), undefined, true],
    [link("Cart", { type: "ref" }), { checkRef: false }, false],
    [link("Cart", { type: "external" }), { checkExternal: false }, false],
    [category("Cart"), undefined, false],
    [separator, undefined, false],
    [undefined, undefined, false],
  ])("checks %j with the options %j", (item, options, expected) => {
    expect(isSidebarItemLink(item, options)).toBe(expected)
  })
})

describe("areSidebarItemsEqual", () => {
  it.each([
    [separator, separator, true],
    [separator, link("Cart"), false],
    [link("Cart"), link("Cart"), true],
    [link("Cart"), link("Cart", { type: "ref" }), false],
    [link("Cart"), link("Cart", { path: "/other" }), false],
    [link("Cart"), link("Other", { path: "/cart" }), false],
    [category("Cart"), category("Cart"), true],
    [category("Cart"), category("Other"), false],
    [sidebar("cart"), sidebar("cart"), true],
    [sidebar("cart"), sidebar("other"), false],
  ])("compares %j and %j", (itemA, itemB, expected) => {
    expect(areSidebarItemsEqual({ itemA, itemB })).toBe(expected)
  })

  it("compares links only by path without comparing titles", () => {
    expect(
      areSidebarItemsEqual({
        itemA: link("Cart"),
        itemB: link("Other", { path: "/cart" }),
        compareTitles: false,
      })
    ).toBe(true)
  })
})

describe("finding items", () => {
  const nestedItem = link("Nested")
  const sidebarItems = [
    separator,
    link("First"),
    sidebar("parent", [category("Category", [sidebar("child", [nestedItem])])]),
  ]

  it("finds nested items", () => {
    expect(findSidebarItem({ sidebarItems, item: link("Nested") })).toBe(
      nestedItem
    )
  })

  it("doesn't find nested items without checking children", () => {
    expect(
      findSidebarItem({
        sidebarItems,
        item: link("Nested"),
        checkChildren: false,
      })
    ).toBeUndefined()
  })

  it("returns the IDs of the item's parent sidebars from the outermost", () => {
    expect(
      getSidebarItemWithHistory({ sidebarItems, item: link("Nested") })
    ).toEqual({ item: nestedItem, sidebarHistory: ["parent", "child"] })
  })

  it("returns no history for missing items", () => {
    expect(
      getSidebarItemWithHistory({ sidebarItems, item: link("Missing") })
    ).toEqual({ item: undefined, sidebarHistory: [] })
  })
})
