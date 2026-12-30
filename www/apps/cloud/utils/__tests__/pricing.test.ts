import { existsSync, readFileSync } from "fs"
import path from "path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockFetch = vi.fn()

vi.mock("../sanity-client", () => ({
  sanityClient: { fetch: (query: string) => mockFetch(query) },
}))

import {
  featureLinks,
  getBlockLines,
  getPricingButtonUrl,
  getPricingMarkdown,
  isPricingAvailable,
  loadPricingData,
} from "../pricing"
import type { Block, FeatureTableFields, HeroPricingFields } from "../types"

const baseUrl = "https://docs.medusajs.com"

const createBlock = (
  text: string,
  type: "span" | "tooltipBlock" = "span"
): Block =>
  ({
    _key: text,
    _type: "block",
    children: [{ _key: text, _type: type, text }],
  }) as unknown as Block

const heroPricing = {
  options: [
    {
      title: "Pro",
      subtitle: "$299",
      description: "For growing businesses",
      pre_features: "Everything in Hobby, plus:",
      features: ["Autoscaling", "Previews"],
      buttons: [
        { link: { label: "Sign up", url: "https://cloud.medusajs.com" } },
        { link: { label: "Contact", path: "/contact" } },
      ],
    },
    { title: "Hobby", subtitle: "$29", features: [], buttons: [] },
  ],
} as unknown as HeroPricingFields

const featureTable = {
  columnHeaders: ["Hobby", "Pro"],
  featureSections: [
    {
      header: { subtitle: "Commerce", title: "Commerce features" },
      rows: [
        {
          column1: [
            createBlock("Orders"),
            createBlock("Per month", "tooltipBlock"),
          ],
          column2: [createBlock("1 | 2")],
          column3: [createBlock("Unlimited"), createBlock("")],
        },
      ],
    },
  ],
} as unknown as FeatureTableFields

const queryResult = [
  { _type: "featureTable", featureTableFields: featureTable },
  { _type: "heroPricing", heroPricingFields: heroPricing },
]

beforeEach(() => {
  mockFetch.mockReset().mockResolvedValue(queryResult)
  vi.stubEnv("NEXT_PUBLIC_ENV", undefined)
  vi.stubEnv("NEXT_PUBLIC_VERCEL_ENV", undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("featureLinks", () => {
  const getPagePath = (pathname: string) => {
    const [project, ...rest] = pathname.slice(1).split("/")
    const segments = ["cloud", "resources", "user-guide"].includes(project)
      ? [project, "app", ...rest]
      : ["book", "app", project, ...rest]

    return path.join(process.cwd(), "..", ...segments, "page.mdx")
  }

  const getHeadingIds = (content: string) =>
    Array.from(content.matchAll(/^#{2,6} (.+)$/gm), ([, heading]) =>
      heading
        .trim()
        .toLowerCase()
        .replace(/[^\w\- ]/g, "")
        .replaceAll(" ", "-")
    )

  test.each(Object.entries(featureLinks))(
    "links '%s' to an existing page and section: %s",
    (_, link) => {
      const [pathname, hash] = link.split("#")
      const pagePath = getPagePath(pathname)
      expect(existsSync(pagePath)).toBe(true)
      if (hash) {
        expect(getHeadingIds(readFileSync(pagePath, "utf-8"))).toContain(hash)
      }
    }
  )
})

describe("isPricingAvailable", () => {
  test("is available by default", () => {
    expect(isPricingAvailable()).toBe(true)
  })

  test.each([
    ["NEXT_PUBLIC_ENV", "CI"],
    ["NEXT_PUBLIC_ENV", "preview"],
    ["NEXT_PUBLIC_VERCEL_ENV", "preview"],
  ])("isn't available when %s is %s", (name, value) => {
    vi.stubEnv(name, value)
    expect(isPricingAvailable()).toBe(false)
  })
})

describe("loadPricingData", () => {
  test("returns the plans and features", async () => {
    expect(await loadPricingData()).toEqual({ heroPricing, featureTable })
  })

  test.each([0, 1])("returns null when item %i is missing", async (index) => {
    mockFetch.mockResolvedValue([queryResult[index]])
    expect(await loadPricingData()).toBeNull()
  })
})

describe("getPricingButtonUrl", () => {
  test.each([
    [{ url: "https://a.com", path: "/b" }, "https://a.com"],
    [{ path: "https://b.com" }, "https://b.com"],
    [{ path: "/contact" }, "https://medusajs.com/contact"],
  ])("resolves %o to %s", (link, expected) => {
    expect(
      getPricingButtonUrl({ _type: "link", label: "", type: "", ...link })
    ).toBe(expected)
  })
})

describe("getBlockLines", () => {
  test("links known features case-insensitively", () => {
    expect(
      getBlockLines([createBlock(" ORDERS "), createBlock("Other")], baseUrl)
    ).toEqual([
      `[ORDERS](${baseUrl}/resources/commerce-modules/order)`,
      "Other",
    ])
  })

  test("includes tooltips only when enabled", () => {
    const blocks = [createBlock("Per month", "tooltipBlock")]
    expect(getBlockLines(blocks, baseUrl)).toEqual([""])
    expect(getBlockLines(blocks, baseUrl, { includeTooltips: true })).toEqual([
      "_Per month_",
    ])
  })

  test("ignores missing and unsupported blocks", () => {
    expect(getBlockLines(undefined as unknown as Block[], baseUrl)).toEqual([])
    expect(
      getBlockLines([{ _type: "image" } as unknown as Block], baseUrl)
    ).toEqual([])
  })
})

describe("getPricingMarkdown", () => {
  test("includes the plans", async () => {
    const md = await getPricingMarkdown(baseUrl)
    expect(md).toContain(
      [
        "### Pro",
        "**$299**",
        "For growing businesses",
        "Everything in Hobby, plus:",
        "- Autoscaling\n- Previews",
        "[Sign up](https://cloud.medusajs.com) · [Contact](https://medusajs.com/contact)",
        "### Hobby",
        "**$29**",
        "---",
      ].join("\n\n")
    )
  })

  test("includes the features as an escaped table", async () => {
    const md = await getPricingMarkdown(baseUrl)
    expect(md).toContain(
      [
        "### Commerce",
        "Commerce features",
        [
          "| Feature | Hobby | Pro |",
          "| --- | --- | --- |",
          `| [Orders](${baseUrl}/resources/commerce-modules/order)<br />_Per month_ | 1 \\| 2 | Unlimited |`,
        ].join("\n"),
      ].join("\n\n")
    )
  })

  test("returns an empty string when pricing isn't available", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENV", "CI")
    expect(await getPricingMarkdown(baseUrl)).toBe("")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("returns an empty string when the data is missing", async () => {
    mockFetch.mockResolvedValue([])
    expect(await getPricingMarkdown(baseUrl)).toBe("")
  })
})
