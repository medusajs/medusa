import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock data
const mockEntries = vi.hoisted(() => {
  const contents: Record<string, object> = {
    "2026-08-10": {
      title: " Custom domains ",
      content:
        "[Domains](/environments/custom-domains), [Anchor](#a), [External](https://example.com)",
      summary: "Added domains.",
      image: "https://example.com/image.png",
    },
  }
  // 60 entries, newest first, to exceed the maximum page size
  const dates = [
    "2026-08-10",
    ...Array.from(
      { length: 59 },
      (_, i) =>
        `${2025 - Math.floor(i / 12)}-${`${12 - (i % 12)}`.padStart(2, "0")}-05`
    ),
  ]

  return dates.map((date) => ({
    date,
    load: vi.fn(async () => ({
      default: { date, content: `Content ${date}`, ...contents[date] },
    })),
  }))
})
vi.mock("@/generated/changelog/index.mjs", () => ({
  changelogEntries: mockEntries,
}))

import {
  formatChangelogDate,
  getChangelogCount,
  getChangelogEntry,
  getChangelogEntryId,
  getChangelogMarkdown,
  getChangelogPage,
} from "../changelog"

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/cloud")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("formatChangelogDate", () => {
  test.each([
    ["2026-08-04", "August 4, 2026"],
    ["2026-12-31", "December 31, 2026"],
    ["2026-13-01", "2026-13-01"],
    ["invalid", "invalid"],
  ])("formats %s as %s", (date, expected) => {
    expect(formatChangelogDate(date)).toBe(expected)
  })
})

describe("getChangelogEntryId", () => {
  test("creates an ID from the date", () => {
    expect(getChangelogEntryId("2026-08-04")).toBe("august-4-2026")
  })
})

describe("getChangelogCount", () => {
  test("returns the number of entries", () => {
    expect(getChangelogCount()).toBe(60)
  })
})

describe("getChangelogEntry", () => {
  test("returns the entry and loads only its file", async () => {
    expect(await getChangelogEntry("2026-08-10")).toEqual({
      id: "august-10-2026",
      title: "Custom domains",
      date: "2026-08-10",
      displayDate: "August 10, 2026",
      summary: "Added domains.",
      image: "https://example.com/image.png",
      content: expect.stringContaining("(/environments/custom-domains)"),
    })
    expect(mockEntries[0].load).toHaveBeenCalledOnce()
    expect(mockEntries[1].load).not.toHaveBeenCalled()
  })

  test("falls back to the date for the title and null for missing fields", async () => {
    expect(await getChangelogEntry("2025-12-05")).toMatchObject({
      title: "December 5, 2025",
      summary: null,
      image: null,
    })
  })

  test("returns null for unknown dates", async () => {
    expect(await getChangelogEntry("2000-01-01")).toBeNull()
  })

  test.each(["https://docs.medusajs.com", "https://docs.medusajs.com/"])(
    "makes only root-relative links absolute with base URL %s",
    async (baseUrl) => {
      const entry = await getChangelogEntry("2026-08-10", baseUrl)
      expect(entry?.content).toBe(
        "[Domains](https://docs.medusajs.com/cloud/environments/custom-domains), [Anchor](#a), [External](https://example.com)"
      )
    }
  )
})

describe("getChangelogPage", () => {
  test("returns the first page by default", async () => {
    const page = await getChangelogPage()
    expect(page).toMatchObject({
      page: 1,
      limit: 10,
      count: 60,
      has_more: true,
    })
    expect(page.entries.map(({ date }) => date)).toEqual(
      mockEntries.slice(0, 10).map(({ date }) => date)
    )
    expect(mockEntries[10].load).not.toHaveBeenCalled()
  })

  test("returns the last page", async () => {
    const page = await getChangelogPage({ page: 3, limit: 25 })
    expect(page.entries).toHaveLength(10)
    expect(page.has_more).toBe(false)
  })

  test("returns no entries after the last page", async () => {
    const page = await getChangelogPage({ page: 100 })
    expect(page.entries).toEqual([])
    expect(page.has_more).toBe(false)
  })

  test.each([
    [
      { page: 0, limit: 0 },
      { page: 1, limit: 1 },
    ],
    [
      { page: -5, limit: -5 },
      { page: 1, limit: 1 },
    ],
    [
      { page: 1.9, limit: 2.9 },
      { page: 1, limit: 2 },
    ],
    [
      { page: 1, limit: 1000 },
      { page: 1, limit: 50 },
    ],
  ])("normalizes %o to %o", async (options, expected) => {
    const page = await getChangelogPage(options)
    expect(page).toMatchObject(expected)
    expect(page.entries).toHaveLength(expected.limit)
  })
})

describe("getChangelogMarkdown", () => {
  test("includes all entries with absolute links", async () => {
    const sections = (
      await getChangelogMarkdown("https://docs.medusajs.com")
    ).split("\n\n---\n\n")
    expect(sections).toHaveLength(60)
    expect(sections[0]).toContain(
      "## Custom domains\n\n_August 10, 2026_\n\n[Domains](https://docs.medusajs.com/cloud/environments/custom-domains)"
    )
    expect(sections[1]).toBe(
      "## December 5, 2025\n\n_December 5, 2025_\n\nContent 2025-12-05"
    )
  })
})
