import { unflattenObjectKeys } from "../unflatten-object-keys"

describe("unflattenWhereClauses", () => {
  it("should unflatten where clauses", () => {
    const where = {
      "variants.sku": { $like: "%-1" },
      "variants.prices.amount": { $gt: 30 },
      "variants.prices.currency_code": "USD",
      variants: {
        prices: {
          something: "else",
        },
      },
    }

    const result = unflattenObjectKeys(where)

    expect(result).toEqual({
      variants: {
        prices: {
          something: "else",
          amount: {
            $gt: 30,
          },
          currency_code: "USD",
        },
        sku: {
          $like: "%-1",
        },
      },
    })
  })

  it("should unflatten obj", () => {
    const where = {
      created_at: "ASC",
    }

    const result = unflattenObjectKeys(where)

    expect(result).toEqual({
      created_at: "ASC",
    })
  })

  it("does not pollute the object prototype through a __proto__ key", () => {
    expect(Object.prototype["polluted"]).toBeUndefined()

    const result = unflattenObjectKeys(
      JSON.parse(
        '{"__proto__.polluted": "yes", "__proto__": { "polluted": "yes" }}'
      )
    )

    expect(Object.prototype["polluted"]).toBeUndefined()
    expect({}["polluted"]).toBeUndefined()
    expect(result["polluted"]).toBeUndefined()
    expect(result).toEqual({})
  })

  it("skips constructor and prototype keys", () => {
    const result = unflattenObjectKeys({
      "constructor.prototype.polluted": "yes",
      "items.prototype.polluted": "yes",
      prototype: "yes",
      id: "ASC",
    })

    expect(Object.prototype["polluted"]).toBeUndefined()
    expect(Object.getOwnPropertyNames(result)).toEqual(["id"])
    expect(result.id).toEqual("ASC")
  })
})
