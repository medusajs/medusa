import { ProjectReflection, ReferenceType, UnknownType } from "typedoc"
import { afterEach, describe, expect, it } from "vitest"
import {
  getFunctionType,
  getReflectionType,
  getType,
  hasTypes,
} from "../get-type-str.js"
import {
  clearReflectionRoutes,
  setReflectionRoute,
} from "../reflection-routes.js"
import { convert } from "./convert.js"

afterEach(() => {
  clearReflectionRoutes()
})

const getAliasType = async (
  type: string,
  options: Omit<Parameters<typeof getType>[0], "reflectionType"> = {}
) => {
  const { getType: getReflectedType } = await convert(
    `export type Value<T = unknown, U = unknown> = ${type}`
  )

  return getType({ reflectionType: getReflectedType("Value"), ...options })
}

describe("getType", () => {
  it.each([
    ["string", "`string`"],
    [`"order"`, `\`"order"\``],
    [`"bigint"`, `\`"bigint"\``],
    ["10", "`10`"],
    ["-10n", "`-10n`"],
    ["string | null", "`string` \\| `null`"],
    ["[string, number]", "[`string`, `number`]"],
    ["keyof T", "keyof T"],
    ["T[keyof T]", "T[keyof T]"],
    [
      "T extends (infer V)[] ? V : never",
      "T extends (infer V)[] ? `V` : `never`",
    ],
    ["Record<string, number>", "`Record<string, number>`"],
    ["`id_${string}`", "`id_${string}`"],
    [
      "(id: string, ...rest: any[]) => void",
      "(`id`: `string`, ...`rest`: `any`[]) => `void`",
    ],
  ])("formats %s", async (type, expected) => {
    expect(await getAliasType(type)).toBe(expected)
  })

  it.each([
    ["(string | number)[]", "(`string` \\| `number`)[]"],
    ["(T & U)[]", "(T & U)[]"],
    ["(() => string)[]", "(() => `string`)[]"],
    ["(keyof T)[]", "(keyof T)[]"],
    ["string[][]", "`string`[][]"],
    ["string | (() => void)", "`string` \\| (() => `void`)"],
    ["T & (string | U)[]", "T & (`string` \\| U)[]"],
    [
      "(T extends string ? 1 : 2) | null",
      "(T extends `string` ? `1` : `2`) \\| `null`",
    ],
  ])("keeps the parentheses of %s", async (type, expected) => {
    expect(await getAliasType(type)).toBe(expected)
  })

  it("formats types without backticks", async () => {
    expect(
      await getAliasType("Record<string, number>", { wrapBackticks: false })
    ).toBe("Record&#60;string, number&#62;")
    expect(
      await getAliasType("<V>(value?: V) => void", { wrapBackticks: false })
    ).toBe("&#60;V&#62;(value?: V) => void")
    expect(
      await getAliasType("{ id: string; name?: string }", {
        wrapBackticks: false,
      })
    ).toBe("&#123; id: string ; name?: string  &#125;")
  })

  it("collapses objects and functions", async () => {
    const object = "{ id: string }"
    const fn = "() => void"

    expect(await getAliasType(object, { collapse: "object" })).toBe("`object`")
    expect(await getAliasType(object, { collapse: "all" })).toBe("`object`")
    expect(await getAliasType(fn, { collapse: "function" })).toBe("`fn`")
    expect(await getAliasType(fn, { collapse: "object" })).toBe("() => `void`")
    expect(await getAliasType(`(${fn})[]`, { collapse: "all" })).toBe("`fn`[]")
  })

  it("formats index signatures", async () => {
    expect(
      await getAliasType("{ [key: string]: number }", { wrapBackticks: false })
    ).toBe("&#123; [key: string]: number;  &#125;")
    expect(await getAliasType("{}", { wrapBackticks: false })).toBe(
      "&#123;&#125;"
    )
  })

  it("separates the overloads of a function", async () => {
    const { get } = await convert(`
export function find(id: string): string
export function find(index: number): number
export function find(value: any): any { return value }`)

    expect(
      getFunctionType({
        modelSignatures: get("find").signatures!,
        wrapBackticks: false,
      })
    ).toBe("((id: string) => string) & ((index: number) => number)")
  })

  it("formats declarations and unknown types", async () => {
    const { get } = await convert(
      "export const order = { id: 1, name: 'test' }"
    )

    expect(
      getReflectionType({ reflectionType: get("order"), collapse: "object" })
    ).toBe("`object`")
    expect(getType({ reflectionType: new UnknownType("a_b<T>") })).toBe(
      "a\\_b&#60;T&#62;"
    )
  })
})

describe("references", () => {
  const convertReference = async () =>
    convert(`
export type Order<T = string> = { value: T }
export type Value = Order<string>
export type List = Order<Order>[]`)

  it("links to the reference's page", async () => {
    const { get, getType: getReflectedType } = await convertReference()
    setReflectionRoute(get("Order"), {
      url: "types/Order/page.mdx",
      hasOwnDocument: true,
    })
    const reflectionType = getReflectedType("Value")

    expect(getType({ reflectionType })).toBe(
      "[Order](types/Order/page.mdx)&#60;string&#62;"
    )
    expect(
      getType({ reflectionType, getRelativeUrlMethod: (url) => `../${url}` })
    ).toBe("[Order](../types/Order/page.mdx)&#60;string&#62;")
    expect(getType({ reflectionType, hideLink: true })).toBe("`Order<string>`")
  })

  it("doesn't link to references without a page", async () => {
    const { getType: getReflectedType } = await convertReference()

    expect(getType({ reflectionType: getReflectedType("Value") })).toBe(
      "Order&#60;string&#62;"
    )
  })

  it("supports references that aren't in the project", async () => {
    const { project, get } = await convertReference()
    setReflectionRoute(get("Order"), {
      url: "types/Order/page.mdx",
      hasOwnDocument: true,
    })
    const getReference = (name: string) =>
      ReferenceType.createBrokenReference(
        name,
        new ProjectReflection("other", project.files),
        "package"
      )
    const external = getReference("External_Type")

    expect(getType({ reflectionType: external })).toBe("`External_Type`")
    external.externalUrl = "https://example.com"
    expect(getType({ reflectionType: external })).toContain(
      "https://example.com"
    )
    expect(getType({ reflectionType: getReference("Order"), project })).toBe(
      "[Order](types/Order/page.mdx)"
    )
  })
})

describe("hasTypes", () => {
  it("checks if any type parameter has a type", async () => {
    const { get } = await convert(`
export type Plain<T> = T[]
export type Constrained<T, U extends string> = [T, U]
export type Default<T = string> = T[]`)

    expect(hasTypes(get("Plain").typeParameters!)).toBe(false)
    expect(hasTypes(get("Constrained").typeParameters!)).toBe(true)
    expect(hasTypes(get("Default").typeParameters!)).toBe(true)
  })
})
