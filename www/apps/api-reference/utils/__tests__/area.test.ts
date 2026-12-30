import { afterEach, describe, expect, test, vi } from "vitest"
import type { OpenAPI } from "types"

vi.mock("@/utils/api-ref-paths", () => ({
  apiRefIntroSections: {
    store: [{ slug: "authentication", title: "Authentication" }],
  },
}))

import { getIntroSection, getTagBySlug, isArea } from "../area"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("isArea", () => {
  test.each([
    ["store", true],
    ["admin", true],
    ["Store", false],
    ["", false],
  ])("checks whether '%s' is an area", (area, expected) => {
    expect(isArea(area)).toBe(expected)
  })
})

describe("getIntroSection", () => {
  test("finds a section by its slug", () => {
    expect(getIntroSection("store", "authentication")?.title).toBe(
      "Authentication"
    )
  })

  test("returns undefined for unknown sections and areas without sections", () => {
    expect(getIntroSection("store", "unknown")).toBeUndefined()
    expect(getIntroSection("admin", "authentication")).toBeUndefined()
  })
})

describe("getTagBySlug", () => {
  const specs = {
    tags: [{ name: "Carts" }, { name: "Gift Cards" }],
  } as OpenAPI.ExpandedDocument

  test("finds a tag by its slug", () => {
    expect(getTagBySlug(specs, "gift-cards")?.name).toBe("Gift Cards")
  })

  test("returns undefined for unknown tags and missing specs", () => {
    expect(getTagBySlug(specs, "unknown")).toBeUndefined()
    expect(getTagBySlug(undefined, "carts")).toBeUndefined()
  })
})

describe("apiRefMetadataBase", () => {
  test.each([
    ["https://docs.medusajs.com", "https://docs.medusajs.com/"],
    ["", "http://localhost:3000/"],
  ])("uses the base URL '%s'", async (baseUrl, expected) => {
    vi.resetModules()
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", baseUrl)
    const { apiRefMetadataBase } = await import("../area")
    expect(apiRefMetadataBase.href).toBe(expected)
  })
})
