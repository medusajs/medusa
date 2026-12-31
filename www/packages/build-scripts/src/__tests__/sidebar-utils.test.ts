import type { Sidebar } from "types"
import { describe, expect, it, vi } from "vitest"

// mock data
const mockTags = vi.hoisted(() => {
  const createTag = (...names: string[]) =>
    names.map((name) => ({ title: name, path: `/${name}` }))
  return {
    cart: createTag("a", "b", "c"),
    server: createTag("b", "c", "d"),
    tutorial: createTag("c", "d"),
  } as Record<string, { title: string; path: string }[]>
})

vi.mock("tags", () => ({
  getTagItems: (name: string) => mockTags[name],
}))

import numberSidebarItems from "../utils/number-sidebar-items.js"
import { parseTags } from "../utils/parse-tags.js"
import { sidebarAttachCommonOptions } from "../utils/sidebar-attach-href-common-options.js"
import { sortSidebarItems } from "../utils/sidebar-sorting.js"
import { validateSidebarUniqueIds } from "../utils/validate-sidebar-unique-ids.js"

const separator: Sidebar.RawSidebarItem = { type: "separator" }

const link = (title: string): Sidebar.RawSidebarItem => ({
  type: "link",
  title,
  path: `/${title}`,
})

describe("parseTags", () => {
  const getPaths = (tags: string) => parseTags(tags).map(({ path }) => path)

  it.each([
    ["cart", ["/a", "/b", "/c"]],
    ["missing", []],
    ["cart+server", ["/b", "/c"]],
    ["cart+server+tutorial", ["/c"]],
    ["cart+server,server+tutorial", ["/b", "/c", "/d"]],
    ["cart+server,-tutorial", ["/b"]],
  ])("parses '%s'", (tags, expected) => {
    expect(getPaths(tags)).toEqual(expected)
  })
})

describe("sidebarAttachCommonOptions", () => {
  it("adds the options to nested items without overriding them", () => {
    expect(
      sidebarAttachCommonOptions([
        separator,
        {
          type: "category",
          title: "Cart",
          loaded: false,
          children: [link("a")],
        },
      ])
    ).toEqual([
      separator,
      {
        type: "category",
        title: "Cart",
        loaded: false,
        children: [{ ...link("a"), loaded: true, children: [] }],
      },
    ])
  })
})

describe("sortSidebarItems", () => {
  const items = [link("c"), link("a"), separator, link("d"), link("b")]

  it("keeps the order by default", () => {
    expect(sortSidebarItems({ items })).toEqual(items)
  })

  it("sorts the items between separators alphabetically", () => {
    expect(sortSidebarItems({ items, type: "alphabetize" })).toEqual([
      link("a"),
      link("c"),
      separator,
      link("b"),
      link("d"),
    ])
  })
})

describe("numberSidebarItems", () => {
  it("numbers nested items and nests top-level links in a category", () => {
    const result = numberSidebarItems([
      {
        type: "category",
        title: " Cart ",
        children: [
          { type: "link", title: "a", path: "/a" },
          { type: "separator" },
          { type: "link", title: "b", path: "/b", chapterTitle: "Chapter B" },
        ],
      },
      { type: "link", title: "c", path: "/c" },
    ])
    expect(result).toMatchObject([
      {
        type: "category",
        title: "1. Cart",
        number: "1.",
        children: [
          { title: "a", number: "1.1.", chapterTitle: "1.1. a" },
          { type: "separator" },
          { title: "b", number: "1.2.", chapterTitle: "1.2. Chapter B" },
        ],
      },
      {
        type: "category",
        title: "2. c",
        children: [{ type: "link", title: "c", path: "/c", number: "2." }],
      },
    ])
  })
})

describe("validateSidebarUniqueIds", () => {
  const sidebar = (
    sidebar_id: string,
    items: Sidebar.RawSidebarItem[] = []
  ): Sidebar.RawSidebar => ({ sidebar_id, title: sidebar_id, items })
  const nested = (sidebar_id: string): Sidebar.RawSidebarItem => ({
    type: "sidebar",
    sidebar_id,
    title: sidebar_id,
  })

  it("accepts unique IDs", () => {
    expect(() =>
      validateSidebarUniqueIds([sidebar("a", [nested("b")]), sidebar("c")])
    ).not.toThrow()
  })

  it.each([
    ["sidebars", [sidebar("a"), sidebar("a")]],
    ["nested sidebars", [sidebar("b", [nested("a")]), sidebar("a")]],
  ])("rejects duplicate IDs in %s", (_, sidebars) => {
    expect(() => validateSidebarUniqueIds(sidebars)).toThrow(
      "Duplicate sidebar item id found: a"
    )
  })
})
