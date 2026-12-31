import { describe, expect, it, vi } from "vitest"
import formatOas from "../format-oas.js"
import parseOas from "../parse-oas.js"

const wrap = (comment: string) => `/**\n ${comment}*/\n\n`

describe("formatOas", () => {
  it("formats the OAS as a comment", () => {
    expect(formatOas({ operationId: "GetProducts" }, "@oas [get] /a")).toBe(
      "* @oas [get] /a\n * operationId: GetProducts\n * \n"
    )
  })
})

describe("parseOas", () => {
  it("parses a formatted OAS without changing it", () => {
    const oas = {
      operationId: "GetProducts",
      description: `First paragraph ${"long ".repeat(60)}\n\nSecond paragraph.`,
      tags: ["Products"],
    }

    expect(parseOas(wrap(formatOas(oas, "@oas [get] /a")))).toEqual({
      oas,
      oasPrefix: "@oas [get] /a",
    })
  })

  it("returns undefined for content that isn't an OAS", () => {
    expect(parseOas("/**\n * @schema Product\n * type: object\n */")).toBe(
      undefined
    )
    expect(parseOas("")).toBe(undefined)
  })

  it("warns and returns undefined for invalid YAML", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})

    expect(parseOas("/**\n * @oas [get] /a\n * a: b: c\n */")).toBe(undefined)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("@oas [get] /a"))
    warn.mockRestore()
  })
})
