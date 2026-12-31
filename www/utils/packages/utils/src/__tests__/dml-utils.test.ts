import { ReferenceType } from "typedoc"
import { describe, expect, it } from "vitest"
import {
  getDmlProperties,
  getDmlRelationProperties,
  isDmlEntity,
  isDmlRelation,
} from "../dml-utils.js"
import { convert } from "./convert.js"

const convertDml = async () =>
  convert(`
export interface DMLEntitySchemaBuilder<T> { schema: T }
export interface DmlEntity<TSchema, TName = string> { schema: TSchema; name: TName }
export interface HasMany<T> { value: T }
export interface BelongsToNullable<T> { value: T }
export interface Other<T> { value: T }
export type Schema = { id: string; title: string }
export declare const product: DmlEntity<DMLEntitySchemaBuilder<Schema>>
export declare const inline: DmlEntity<DMLEntitySchemaBuilder<{ id: string }>>
export declare const invalid: DmlEntity<string>
export declare const products: HasMany<typeof product>
export declare const parent: BelongsToNullable<string>
export declare const other: Other<string>
export declare const text: string
export type ProductEntity = DmlEntity<DMLEntitySchemaBuilder<Schema>>
export declare const relation: HasMany<ProductEntity>`)

describe("DML utilities", () => {
  it("detects entities and relations", async () => {
    const { get } = await convertDml()

    expect(isDmlEntity(get("product"))).toBe(true)
    expect(isDmlEntity(get("other"))).toBe(false)
    expect(isDmlEntity(get("text"))).toBe(false)
    expect(isDmlRelation(get("products"))).toBe(true)
    expect(isDmlRelation(get("parent"))).toBe(true)
    expect(isDmlRelation(get("other"))).toBe(false)
    expect(isDmlRelation(get("text"))).toBe(false)
  })

  it("gets the properties of entities", async () => {
    const { getType } = await convertDml()
    const getNames = (name: string, level?: number) =>
      getDmlProperties(getType(name) as ReferenceType, level).map(
        (property) => property.name
      )

    expect(getNames("product")).toEqual(["id", "title"])
    expect(getNames("inline")).toEqual(["id"])
    expect(getNames("invalid")).toEqual([])
    expect(getNames("product", 3)).toEqual([])
  })

  it("gets the properties of related entities", async () => {
    const { getType } = await convertDml()
    const getNames = (name: string) =>
      getDmlRelationProperties(getType(name) as ReferenceType).map(
        (property) => property.name
      )

    expect(getNames("relation")).toEqual(["id", "title"])
    expect(getNames("parent")).toEqual([])
  })
})
