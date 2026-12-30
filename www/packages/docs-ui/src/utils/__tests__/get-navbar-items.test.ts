import { describe, expect, it, vi } from "vitest"
import type { MenuItem, NavigationItem } from "types"

// mock data
const mockNavDropdownItems = vi.hoisted(
  () =>
    [
      {
        type: "link",
        title: "Docs",
        link: "/learn",
        additional_links: ["/deployment"],
      },
      {
        type: "dropdown",
        title: "Tools",
        children: [{ type: "link", title: "CLI", link: "/cli" }],
      },
    ] as unknown as NavigationItem[]
)

vi.mock("../..", () => ({
  navDropdownItems: mockNavDropdownItems,
}))

import { getNavDropdownItems, normalizeMenuItems } from "../get-navbar-items"

const basePath = "https://docs.medusajs.com"

describe("getNavDropdownItems", () => {
  it("adds the base path to all links without changing the original items", () => {
    const original = structuredClone(mockNavDropdownItems)
    expect(getNavDropdownItems({ basePath })).toEqual([
      {
        type: "link",
        title: "Docs",
        link: `${basePath}/learn`,
        additional_links: [`${basePath}/deployment`],
      },
      {
        type: "dropdown",
        title: "Tools",
        children: [{ type: "link", title: "CLI", link: `${basePath}/cli` }],
      },
    ])
    expect(mockNavDropdownItems).toEqual(original)
  })
})

describe("normalizeMenuItems", () => {
  it("adds the base path to nested links and keeps other items", () => {
    const items = [
      { type: "divider" },
      {
        type: "sub-menu",
        title: "Tools",
        items: [{ type: "link", title: "CLI", link: "/cli" }],
      },
    ] as unknown as MenuItem[]
    expect(normalizeMenuItems({ basePath, items })).toEqual([
      { type: "divider" },
      {
        type: "sub-menu",
        title: "Tools",
        items: [{ type: "link", title: "CLI", link: `${basePath}/cli` }],
      },
    ])
  })
})
