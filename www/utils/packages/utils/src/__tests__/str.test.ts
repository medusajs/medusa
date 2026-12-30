import { describe, expect, it } from "vitest"
import * as formatting from "../str-formatting.js"
import {
  escapeChars,
  getHTMLChar,
  getUniqueStrArray,
  stripLineBreaks,
} from "../str-utils.js"

describe("string formatting", () => {
  it.each([
    ["kebabToSnake", "sales-channel-id", "sales_channel_id"],
    ["capitalize", "salesCHANNEL", "Saleschannel"],
    ["wordsToCamel", "Sales channel id", "salesChannelId"],
    ["camelToWords", "salesChannelId", "sales channel id"],
    ["camelToTitle", "salesChannelId", "Sales Channel Id"],
    ["camelToPascal", "salesChannel", "SalesChannel"],
    ["snakeToWords", "SALES_channel", "sales channel"],
    ["snakeToPascal", "sales_channel", "SalesChannel"],
    ["kebabToTitle", "sales-channel", "Sales Channel"],
    ["kebabToCamel", "sales-channel-id", "salesChannelId"],
    ["kebabToPascal", "sales-channel", "SalesChannel"],
    ["wordsToKebab", "Sales Channel", "sales-channel"],
    ["wordsToPascal", "sales channel", "SalesChannel"],
    ["pascalToCamel", "SalesChannel", "salesChannel"],
    ["pascalToWords", "SalesChannel", "Sales Channel"],
  ] as const)("%s formats %s", (method, input, expected) => {
    expect(formatting[method](input)).toBe(expected)
  })

  it.each([
    ["sales_channel", true],
    ["salesChannel", false],
    ["sales-channel", false],
  ])("checks if %s is in snake case", (input, expected) => {
    expect(formatting.isSnakeCase(input)).toBe(expected)
  })

  it.each([
    ["CreateProductDTO", "Product"],
    ["upsertProduct", "Product"],
    ["FilterableProductProps", "Product"],
    ["IProductModuleService", "Product"],
    ["Item", "Item"],
  ])("normalizes %s", (input, expected) => {
    expect(formatting.normalizeName(input)).toBe(expected)
  })
})

describe("string utilities", () => {
  it("replaces characters that MDX parses", () => {
    expect(getHTMLChar("Promise<{ id }>")).toBe(
      "Promise&#60;&#123; id &#125;&#62;"
    )
  })

  it("escapes characters outside inline code", () => {
    expect(escapeChars("a_b | <T> `c_d | <T>` e_f")).toBe(
      "a\\_b \\| &#60;T&#62; `c_d | <T>` e\\_f"
    )
  })

  it("escapes unclosed backticks unless disabled", () => {
    expect(escapeChars("a ` b")).toBe("a \\` b")
    expect(escapeChars("a ` b", false)).toBe("a ` b")
  })

  it("strips line breaks", () => {
    expect(stripLineBreaks(" a\n\tb\r\n  c ")).toBe("a b c")
    expect(stripLineBreaks("")).toBe("")
  })

  it("removes duplicates", () => {
    expect(getUniqueStrArray(["a", "b", "a"])).toEqual(["a", "b"])
  })
})
