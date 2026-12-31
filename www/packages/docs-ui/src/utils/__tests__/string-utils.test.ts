import { describe, expect, it } from "vitest"
import { capitalize } from "../capitalize"
import { decodeStr } from "../decode-str"
import { getJsonLd } from "../get-json-ld"
import { getLinkWithBasePath } from "../get-link-with-base-path"

describe("capitalize", () => {
  it.each([
    ["cart", "Cart"],
    ["Cart", "Cart"],
    ["cart Item", "Cart Item"],
    ["", ""],
  ])("capitalizes '%s'", (str, expected) => {
    expect(capitalize(str)).toBe(expected)
  })
})

describe("decodeStr", () => {
  it("decodes all the escaped characters", () => {
    expect(
      decodeStr("Record&#60;string, &#123; id: A \\| B &#125;&#62; &#60;&#62;")
    ).toBe("Record<string, { id: A | B }> <>")
  })
})

describe("getJsonLd", () => {
  it("escapes tags without changing the data", () => {
    const data = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: "</script><script>alert(1)</script>",
    } as const
    const result = getJsonLd(data)
    expect(result).not.toContain("<")
    expect(JSON.parse(result)).toEqual(data)
  })
})

describe("getLinkWithBasePath", () => {
  it("prefixes the path", () => {
    expect(getLinkWithBasePath("/recipes", "/resources")).toBe(
      "/resources/recipes"
    )
  })
})
