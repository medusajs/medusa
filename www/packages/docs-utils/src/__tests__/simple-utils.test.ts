import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { addExtraToMd } from "../add-extra-to-md.js"
import {
  isExpressionJsVarLiteral,
  isExpressionJsVarObj,
} from "../expression-is-utils.js"
import { oasFileToPath } from "../oas-file-to-path.js"
import { getSectionId } from "../sidebar-utils.js"
import { workerCompatibleFetch } from "../worker-compatible-fetch.js"

describe("addExtraToMd", () => {
  it("adds the instructions around the content", () => {
    const md = addExtraToMd("# Page", {
      baseUrl: "https://docs.medusajs.com",
      basePath: "/resources",
    })
    expect(md).toContain("https://docs.medusajs.com/llms.txt")
    expect(md).toContain(
      "POST https://docs.medusajs.com/resources/agents/feedback"
    )
    expect(md.indexOf("</AgentInstructions>")).toBeLessThan(
      md.indexOf("# Page")
    )
  })

  it("doesn't add an undefined base path", () => {
    const md = addExtraToMd("", { baseUrl: "https://docs.medusajs.com" })
    expect(md).toContain("POST https://docs.medusajs.com/agents/feedback")
    expect(md).not.toContain("undefined")
  })
})

describe("expression checks", () => {
  it.each([
    [{ original: {}, data: "a" }, true, false],
    [{ title: {} }, false, true],
    [null, false, false],
    [undefined, false, false],
    ["a", false, false],
  ])("checks %j", (expression, isLiteral, isObj) => {
    expect(isExpressionJsVarLiteral(expression)).toBe(isLiteral)
    expect(isExpressionJsVarObj(expression)).toBe(isObj)
  })
})

describe("oasFileToPath", () => {
  it.each([
    ["admin_products.yaml", "/admin/products"],
    ["admin_products_{id}.yaml", "/admin/products/{id}"],
    [
      "admin_products_{id}_variants_{variant_id}.yaml",
      "/admin/products/{id}/variants/{variant_id}",
    ],
  ])("converts %s to %s", (fileName, expected) => {
    expect(oasFileToPath(fileName)).toBe(expected)
  })
})

describe("getSectionId", () => {
  it("joins the slugified segments", () => {
    expect(getSectionId([" Gift Cards ", "Get a Card"])).toBe(
      "gift-cards_get-a-card"
    )
  })
})

describe("workerCompatibleFetch", () => {
  const mockFetch = vi.fn()

  beforeEach(() => {
    mockFetch.mockReset()
    mockFetch.mockImplementation(async () => new Response("remote"))
    vi.stubGlobal("fetch", mockFetch)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ["https://docs.medusajs.com", undefined, "remote"],
    ["http://localhost:3000", undefined, "remote"],
    ["/local/path", undefined, "local"],
    ["https://docs.medusajs.com", false, "local"],
    ["/local/path", true, "remote"],
  ])(
    "loads %s when useRemote is %s from the %s source",
    async (url, useRemote, expected) => {
      const result = await workerCompatibleFetch({
        url,
        useRemote,
        responseTransformer: async (res) => res.text(),
        fallbackAction: async () => "local",
      })
      expect(result).toBe(expected)
      expect(mockFetch).toHaveBeenCalledTimes(expected === "remote" ? 1 : 0)
    }
  )
})
