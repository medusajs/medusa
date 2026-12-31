import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import {
  formatWithPrettier,
  getFakeStrValue,
  getReflectionTypeFakeValueStr,
  isReflectionTypeOptional,
} from "../examples-utils.js"
import { convert } from "./convert.js"

async function getFakeValue(type: string, name = "value", types = "") {
  const { getType } = await convert(`${types}\nexport type Value = ${type}`)

  return JSON.parse(
    getReflectionTypeFakeValueStr({ reflectionType: getType("Value"), name })
  )
}

describe("getReflectionTypeFakeValueStr", () => {
  it.each([
    [`"active"`, "active"],
    ["true", true],
    ["5", 5],
    ["10n", 10],
    ["null", null],
    ["string", "{value}"],
    ["string[]", ["{value}"]],
    ["null | string", "{value}"],
    ["undefined | string[]", ["{value}"]],
    [`{ status: "active"; note?: string }`, { status: "active" }],
    [
      "{ first: string } & { second: string }",
      { first: "{value}", second: "{value}" },
    ],
    ["Record<string, string> | string", {}],
    ["{}", {}],
    ["keyof string", "{value}"],
  ])("generates a value for %s", async (type, expected) => {
    expect(await getFakeValue(type)).toEqual(expected)
  })

  it("generates one item for arrays of numbers", async () => {
    expect(await getFakeValue("number[]")).toEqual([expect.any(Number)])
  })

  it("uses the properties' names", async () => {
    expect(
      await getFakeValue("{ id: string; cart_id: string; created_at: string }")
    ).toEqual({
      id: expect.stringMatching(/^id_\w{10,20}$/),
      cart_id: "cart_123",
      created_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    })
  })

  it("supports references", async () => {
    const types = `
export interface Order { id: string; status: Status; note?: string }
export type Status = "pending" | "completed"
export type BigNumberInput = string | number
export type Name = string`

    const order = await getFakeValue("Order", "order", types)
    expect(Object.keys(order).sort()).toEqual(["id", "status"])
    expect(["pending", "completed"]).toContain(order.status)
    expect(await getFakeValue("BigNumberInput", "amount", types)).toEqual(
      expect.any(Number)
    )
    expect(await getFakeValue("Name", "value", types)).toBe("{value}")
  })

  it("uses the value of an enum's member", async () => {
    expect(["add", "remove"]).toContain(
      await getFakeValue(
        "Action",
        "action",
        `export enum Action { ADD = "add", REMOVE = "remove" }`
      )
    )
    expect(await getFakeValue("Empty", "empty", "export enum Empty {}")).toBe(
      "{value}"
    )
  })

  it("stops in recursive types", async () => {
    const value = await getFakeValue(
      "Category",
      "category",
      "export interface Category { parent: Category }"
    )

    expect(JSON.stringify(value).match(/parent/g)?.length).toBeLessThan(10)
  })
})

describe("getFakeStrValue", () => {
  it.each([
    ["boolean", expect.any(Boolean)],
    ["integer", expect.any(Number)],
    ["number", expect.any(Number)],
    ["array", []],
    ["object", {}],
    ["enum", "{value}"],
    ["other", "{value}"],
  ])("generates a value of type %s", (type, expected) => {
    expect(getFakeStrValue({ name: "value", type })).toEqual(expected)
  })

  it("generates dates", () => {
    const date = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/)

    expect(
      getFakeStrValue({ name: "value", type: "string", format: "date-time" })
    ).toEqual(date)
    expect(getFakeStrValue({ name: "updated_at", type: "string" })).toEqual(
      date
    )
  })

  it.each([
    ["region_id", /^reg_123$/],
    ["email", /@/],
    ["currency_code", /^[a-z]{3}$/],
    ["created_by", /^user_\w+$/],
    ["quantity", /^\d+$/],
  ])("generates a value for the name %s", (name, expected) => {
    expect(getFakeStrValue({ name, type: "string" })).toMatch(expected)
  })

  it.each(["metadata", "company", "location", "color"])(
    "doesn't use the faker module %s as a value",
    (name) => {
      expect(getFakeStrValue({ name, type: "string" })).toBe("{value}")
    }
  )
})

describe("isReflectionTypeOptional", () => {
  it("checks if a property is optional", async () => {
    const { get } = await convert(
      "export interface Order { id: string; note?: string }"
    )
    const [id, note] = ["id", "note"].map((name) =>
      get("Order").children!.find((child) => child.name === name)
    )

    expect(isReflectionTypeOptional(id!)).toBe(false)
    expect(isReflectionTypeOptional(note!)).toBe(true)
  })
})

describe("formatWithPrettier", () => {
  it("formats with the config of the file", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "utils-prettier-"))
    try {
      writeFileSync(path.join(root, ".prettierrc"), `{ "semi": false }`)

      expect(
        await formatWithPrettier("const a = 'b';", path.join(root, "index.ts"))
      ).toBe(`const a = "b"\n`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
