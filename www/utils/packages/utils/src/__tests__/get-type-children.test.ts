import { Comment, DeclarationReflection } from "typedoc"
import { describe, expect, it } from "vitest"
import { getTypeChildren } from "../get-type-children.js"
import { convert } from "./convert.js"

const TYPES = `
export type Order = {
  id: string
  total: number
}
export interface Cart {
  id: string
  email: string
  reset(): void
}
export type OrderAlias = Order
`

async function getNames(type: string, maxLevel?: number): Promise<string[]> {
  const { getType, project } = await convert(
    `${TYPES}export type Value = ${type}`
  )

  return getTypeChildren({
    reflectionType: getType("Value"),
    project,
    maxLevel,
  }).map(({ name }) => name)
}

describe("getTypeChildren", () => {
  it.each([
    ["Order", ["id", "total"]],
    ["Cart", ["email", "id", "reset"]],
    ["OrderAlias", ["id", "total"]],
    ["{ id: string }", ["id"]],
    ["Order[]", ["id", "total"]],
    ["Order | { id: number; name: string }", ["id", "total", "name"]],
    ["Order & { name: string }", ["id", "total", "name"]],
    ["Partial<Order>", ["id", "total"]],
    [`Omit<Order, "total">`, ["id"]],
    [`Omit<Order, "total" | "id">`, []],
    [`Pick<Order, "total">`, ["total"]],
    [`Pick<Cart, "id" | "email">`, ["email", "id"]],
    ["string", []],
    ["() => void", []],
  ])("gets the children of %s", async (type, expected) => {
    expect((await getNames(type)).sort()).toEqual([...expected].sort())
  })

  it("doesn't change the original type's children", async () => {
    const { get, getType, project } = await convert(
      `${TYPES}export type Value = Omit<Order, "total">`
    )
    const getChildren = () =>
      getTypeChildren({ reflectionType: getType("OrderAlias"), project })
    const originalChildren = getChildren()

    getTypeChildren({ reflectionType: getType("Value"), project })

    expect(getChildren()).toEqual(originalChildren)
    expect(get("Order").children).toHaveLength(2)
  })

  it("skips ignored children", async () => {
    const { get, getType, project } = await convert(
      `${TYPES}export type Value = Cart`
    )
    const [email, reset] = ["email", "reset"].map(
      (name) => get("Cart").getChildByName(name) as DeclarationReflection
    )
    const ignored = new Comment([], [], new Set(["@ignore"]))
    email.comment = ignored
    reset.signatures![0].comment = ignored

    expect(
      getTypeChildren({ reflectionType: getType("Value"), project }).map(
        ({ name }) => name
      )
    ).toEqual(["id"])
  })

  it("stops at the maximum level", async () => {
    expect(await getNames("Order[][]", 2)).toEqual([])
    expect(await getNames("Order[][]", 3)).toEqual(["id", "total"])
  })
})
