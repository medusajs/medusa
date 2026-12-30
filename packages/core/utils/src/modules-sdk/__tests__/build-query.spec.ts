import { raw } from "@medusajs/deps/mikro-orm/core"
import { FindConfig } from "@medusajs/types"
import { SoftDeletableFilterKey } from "../../dal/mikro-orm/mikro-orm-soft-deletable-filter"
import { buildQuery } from "../build-query"

describe("buildQuery", () => {
  test("should return empty where and basic options when no filters or config provided", () => {
    const result = buildQuery()
    expect(result).toEqual({
      where: {},
      options: {
        populate: [],
        fields: undefined,
        limit: undefined,
        offset: undefined,
      },
    })
  })

  test("should build basic where clause", () => {
    const filters = { name: "test", age: 25 }
    const result = buildQuery(filters)
    expect(result.where).toEqual(filters)
  })

  test("should handle array values in filters", () => {
    const filters = { id: [1, 2, 3, 3] }
    const result = buildQuery(filters)
    expect(result.where).toEqual({ id: [1, 2, 3] }) // Deduplication
  })

  test("should handle nested object filters", () => {
    const filters = { user: { name: "John", age: 30 } }
    const result = buildQuery(filters)
    expect(result.where).toEqual(filters)
  })

  test("should handle $or operator", () => {
    const filters = { $or: [{ name: "John" }, { age: 30 }] }
    const result = buildQuery(filters)
    expect(result.where).toEqual(filters)
  })

  test("should handle $and operator", () => {
    const filters = { $and: [{ name: "John" }, { age: 30 }] }
    const result = buildQuery(filters)
    expect(result.where).toEqual(filters)
  })

  test("should apply config options", () => {
    const config: FindConfig<any> = {
      relations: ["user", "order"],
      select: ["id", "name"],
      take: 10,
      skip: 5,
      order: { createdAt: "DESC" },
    }
    const result = buildQuery({}, config)
    expect(result.options).toMatchObject({
      populate: ["user", "order"],
      fields: ["id", "name"],
      limit: 10,
      offset: 5,
      orderBy: { createdAt: "DESC" },
    })
  })

  test("should build pagination with values of 0", () => {
    const config: FindConfig<any> = {
      take: 0,
      skip: 0,
    }
    const result = buildQuery({}, config)
    expect(result.options).toMatchObject({
      limit: 0,
      offset: 0,
    })
  })

  test("should handle withDeleted flag", () => {
    const filters = { deleted_at: "some-value" }
    const result = buildQuery(filters, { withDeleted: true })
    expect(result.options.filters).toHaveProperty(SoftDeletableFilterKey)
    expect(result.options.filters?.[SoftDeletableFilterKey]).toEqual({
      withDeleted: true,
    })
  })

  test("should apply additional filters from config", () => {
    const config = {
      filters: {
        customFilter: { someOption: true },
      },
    }
    const result = buildQuery({}, config)
    expect(result.options.filters).toHaveProperty("customFilter")
    expect(result.options.filters?.["customFilter"]).toEqual({
      someOption: true,
    })
  })

  test("should merge options from config", () => {
    const config = {
      options: {
        customOption: "value",
      },
    }
    const result = buildQuery({}, config)
    expect(result.options).toHaveProperty("customOption", "value")
  })

  test("should not take __internal from config options", () => {
    const crossModuleJoins = [{ link: {}, target: {} }] as any
    const result = buildQuery(
      {},
      {
        options: { __internal: { crossModuleJoins }, customOption: "value" },
      }
    )
    expect(result.options.__internal).toBeUndefined()
    expect(result.options).toHaveProperty("customOption", "value")
  })

  test.each([
    ["top level", { "e0.title??": "value" }],
    ["single placeholder", { "e0.title?": "value" }],
    ["nested relation", { items: { "e1.title??": "value" } }],
    ["$and", { $and: [{ "e0.title??": "value" }] }],
    ["$or", { $or: [{ id: "1" }, { "e0.title??": "value" }] }],
    ["$not", { $not: { "e0.title??": "value" } }],
    ["array of conditions", { items: [{ "e1.title??": "value" }] }],
    ["JSON property", { metadata: { "key??": "value" } }],
    [
      "object with an own constructor key",
      { items: { constructor: { name: "x" }, "e1.title??": "value" } },
    ],
  ])("should refuse a placeholder in a filter key: %s", (_, filters) => {
    expect(() => buildQuery(filters)).toThrow(/Invalid query key/)
  })

  test("should keep placeholders in filter values", () => {
    const filters = {
      title: "what?",
      $or: [{ title: { $ilike: "%??%" } }, { title: ["a?", "b??"] }],
    }
    expect(buildQuery(filters).where).toEqual(filters)
  })

  test("should keep raw query fragments used as filter keys", () => {
    const key = raw("title = ?", ["value"]).toString()
    expect(buildQuery({ [key]: [] }).where).toEqual({ [key]: [] })
  })

  test.each([
    ["order", { order: { "e0.title??": "ASC" } }],
    ["nested order", { order: { items: { "title??": "ASC" } } }],
    ["select", { select: ["title??"] }],
    ["relations", { relations: ["items??"] }],
    ["options.orderBy", { options: { orderBy: [{ "title??": "ASC" }] } }],
    ["options.having", { options: { having: { "e0.id??": "value" } } }],
    ["options.groupBy", { options: { groupBy: ["e0.id??"] } }],
    ["options.schema", { options: { schema: "public??" } }],
    [
      "options.populateWhere",
      { options: { populateWhere: { items: { "e1.title??": "value" } } } },
    ],
  ])("should refuse a placeholder in %s", (_, config) => {
    expect(() => buildQuery({}, config as FindConfig<any>)).toThrow(
      /Invalid query key/
    )
  })

  test.each([
    ["indexHint", { indexHint: "; select 1; --" }],
    ["having", { having: "true); select 1; --" }],
  ])("should refuse raw SQL in the %s option", (name, options) => {
    expect(() => buildQuery({}, { options })).toThrow(name)
  })

  test("should keep a having option with conditions", () => {
    const having = { id: { $ne: "what?" } }
    expect(buildQuery({}, { options: { having } }).options).toHaveProperty(
      "having",
      having
    )
  })
})
