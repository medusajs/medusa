import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import customOptions from "../../constants/custom-options.js"
import mergerJsonOptions from "../../constants/merger-json-options.js"
import allReferences, { modules } from "../../constants/references.js"
import { customModulesOptions } from "../../constants/references-details.js"
import generate from "../generate.js"

const { generateReference } = vi.hoisted(() => ({ generateReference: vi.fn() }))
vi.mock("../../utils/generate-reference.js", () => ({
  default: generateReference,
}))
vi.mock("@medusajs/core-flows", () => ({}))
vi.mock("@medusajs/loyalty-plugin/workflows", () => ({}))

beforeEach(() => {
  generateReference.mockReset()
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "info").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const getGenerated = () =>
  generateReference.mock.calls.map(([{ referenceName }]) => referenceName)

describe("generate", () => {
  it("generates the service and models of a module", async () => {
    await generate(["cart"], { merge: false })

    expect(getGenerated()).toEqual(["cart", "cart-models"])
    expect(generateReference).toHaveBeenCalledWith({
      options: expect.objectContaining({ name: "cart" }),
      referenceName: "cart",
      outputType: "json",
    })
  })

  it("uses the custom options of a module", async () => {
    await generate(["inventory-next"], { merge: false })

    generateReference.mock.calls.forEach(([{ options, referenceName }]) => {
      expect(options.entryPoints).toEqual(
        customModulesOptions[referenceName].entryPoints
      )
    })
  })

  it("generates custom references", async () => {
    await generate(["dml"], { merge: false })

    expect(generateReference.mock.calls).toEqual([
      [
        {
          options: customOptions.dml,
          referenceName: "dml",
          outputType: "json",
        },
      ],
    ])
  })

  it("generates all references", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    await generate(["all"], { merge: false })

    expect(console.warn).not.toHaveBeenCalled()
    expect(getGenerated().sort()).toEqual(
      [...allReferences, ...modules.map((name) => `${name}-models`)].sort()
    )
  })

  it("passes no options for unknown references", async () => {
    await generate(["unknown"], { merge: false })

    expect(generateReference).toHaveBeenCalledWith(
      expect.objectContaining({ options: undefined })
    )
  })

  it("continues if a reference fails", async () => {
    generateReference.mockImplementation(async ({ referenceName }) => {
      if (["cart-models", "dml"].includes(referenceName)) {
        throw new Error(`${referenceName} failed`)
      }
    })
    await generate(["cart", "dml", "types"], { merge: false })

    expect(getGenerated()).toEqual(["cart", "cart-models", "dml", "types"])
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining("Error generating for dml")
    )
  })

  it("merges the references after generating them", async () => {
    await generate(["dml"], { merge: true })

    expect(getGenerated()).toEqual(["dml", "merge"])
    expect(generateReference).toHaveBeenLastCalledWith({
      options: mergerJsonOptions,
      referenceName: "merge",
      outputType: "doc",
      startLog: false,
    })
  })
})
