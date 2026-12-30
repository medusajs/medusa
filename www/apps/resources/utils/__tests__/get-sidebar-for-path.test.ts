import { describe, expect, test, vi } from "vitest"

// mock data
const mockSidebar = vi.hoisted(() => (id: string) => ({
  default: { sidebar_id: id, title: id, items: [] },
}))
vi.mock("@/generated/generated-recipes-sidebar.mjs", () =>
  mockSidebar("recipes")
)
vi.mock("@/generated/generated-how-to-tutorials-sidebar.mjs", () =>
  mockSidebar("how-to-tutorials")
)
vi.mock("@/generated/generated-integrations-sidebar.mjs", () =>
  mockSidebar("integrations")
)
vi.mock("@/generated/generated-storefront-development-sidebar.mjs", () =>
  mockSidebar("storefront-development")
)
vi.mock("@/generated/generated-tools-sidebar.mjs", () => mockSidebar("tools"))
vi.mock("@/generated/generated-infrastructure-modules-sidebar.mjs", () =>
  mockSidebar("infrastructure-modules")
)
vi.mock("@/generated/generated-commerce-modules-sidebar.mjs", () =>
  mockSidebar("commerce-modules")
)
vi.mock("@/generated/generated-enterprise-sidebar.mjs", () =>
  mockSidebar("enterprise")
)
vi.mock("@/generated/generated-references-sidebar.mjs", () =>
  mockSidebar("references")
)
vi.mock("@/generated/generated-troubleshooting-sidebar.mjs", () =>
  mockSidebar("troubleshooting")
)

import { getSidebarForPath } from "../get-sidebar-for-path"

describe("getSidebarForPath", () => {
  test.each([
    ["/recipes", "recipes"],
    ["/recipes/marketplace", "recipes"],
    ["/how-to-tutorials/tutorials/loyalty-points", "how-to-tutorials"],
    ["/deployment", "how-to-tutorials"],
    ["/integrations/guides/sanity", "integrations"],
    ["/storefront-development/cart", "storefront-development"],
    ["/js-sdk", "tools"],
    ["/references/js-sdk/admin", "tools"],
    ["/infrastructure-modules/file", "infrastructure-modules"],
    ["/references/event-service", "infrastructure-modules"],
    ["/commerce-modules/cart", "commerce-modules"],
    ["/references/auth/provider", "commerce-modules"],
    ["/references/store-credit", "commerce-modules"],
    ["/enterprise", "enterprise"],
    ["/references/audit", "enterprise"],
    ["/references/events", "references"],
    ["/references/medusa-workflows/createCartWorkflow", "references"],
    ["/troubleshooting/errors", "troubleshooting"],
  ])("returns the sidebar of %s", async (path, expected) => {
    expect((await getSidebarForPath(path)).sidebar_id).toBe(expected)
  })

  test.each(["/", "/unknown"])(
    "returns an empty default sidebar for %s",
    async (path) => {
      expect(await getSidebarForPath(path)).toEqual({
        sidebar_id: "default",
        title: "",
        items: [],
      })
    }
  )
})
