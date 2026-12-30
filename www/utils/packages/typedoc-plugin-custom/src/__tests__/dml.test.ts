import { DeclarationReflection, ReferenceType } from "typedoc"
import { describe, expect, it } from "vitest"
import { getDmlProperties } from "utils"
import { load as dmlDescriptions } from "../dml-descriptions.js"
import { DmlRelationsResolver } from "../dml-relations-resolver.js"
import { load as dmlTypesNormalizer } from "../dml-types-normalizer.js"
import { MermaidDiagramDMLGenerator } from "../mermaid-diagram-dml-generator.js"
import { convert } from "./project.js"
import { getSummary } from "./tree.js"

const DML = `
export declare class DMLEntitySchemaBuilder<S> { schema: S }
export declare class DmlEntity<S, N> { schema: S; name: N }
export declare class TextProperty { type: "text" }
export declare class BooleanProperty { type: "boolean" }
export declare class NullableModifier<T, S> { value: T; schema: S }
export declare class PrimaryKeyModifier<T, S> { value: T; schema: S }
export declare class HasOne<T> { one: T }
export declare class HasMany<T> { many: T }
export declare class ManyToMany<T> { pivot: T }
export declare class BelongsTo<T> { belongs: T }
`
const MODELS = `
import {
  BelongsTo, BooleanProperty, DmlEntity, DMLEntitySchemaBuilder, HasMany,
  HasOne, ManyToMany, NullableModifier, PrimaryKeyModifier, TextProperty,
} from "./dml"
export declare const Cart: DmlEntity<DMLEntitySchemaBuilder<{
  id: PrimaryKeyModifier<string, TextProperty>
  /** The cart's email. */
  email: NullableModifier<string, TextProperty>
  is_paid: BooleanProperty
  items: HasMany<() => typeof Item>
  address: HasOne<() => typeof Address>
  tags: ManyToMany<() => typeof Tag>
}>, "Cart">
/** Not a data model. */
export const notModel = 1
export declare const Item: DmlEntity<DMLEntitySchemaBuilder<{
  title: TextProperty
  cart: BelongsTo<() => typeof Cart>
}>, "Item">
export declare const Address: DmlEntity<DMLEntitySchemaBuilder<{
  city: TextProperty
}>, "Address">
export declare const Tag: DmlEntity<DMLEntitySchemaBuilder<{
  value: TextProperty
}>, "Tag">
`

async function convertModels(options: Record<string, unknown> = {}) {
  const { project } = await convert({
    files: { "dml.ts": DML, "index.ts": MODELS },
    options: {
      resolveDmlRelations: true,
      normalizeDmlTypes: true,
      generateDMLsDiagram: true,
      diagramDMLAddToFile: "{root}/index.ts",
      ...options,
    },
    load: (app) => {
      dmlTypesNormalizer(app)
      dmlDescriptions(app)
      new DmlRelationsResolver(app)
      new MermaidDiagramDMLGenerator(app)
    },
  })
  const getProperty = (model: string, name: string) => {
    const { type } = project.getChildByName(model) as DeclarationReflection
    const property = getDmlProperties(type as ReferenceType).find(
      (child) => child.name === name
    )
    if (!property) {
      throw new Error(`${model}.${name} doesn't exist`)
    }
    return property
  }

  return { project, getProperty }
}

describe("DML plugins", () => {
  it("unwraps nullable and primary key modifiers", async () => {
    const { getProperty } = await convertModels()

    expect(getProperty("Cart", "email").type?.toString()).toBe("TextProperty")
    expect(getProperty("Cart", "email").flags.isOptional).toBe(true)
    expect(getProperty("Cart", "id").type?.toString()).toBe(
      "PrimaryKeyModifier<TextProperty>"
    )
    expect(getProperty("Cart", "id").flags.isOptional).toBe(false)
  })

  it("describes properties, preferring their TSDocs", async () => {
    const { getProperty } = await convertModels()

    expect(getSummary(getProperty("Cart", "email").comment)).toBe(
      "The cart's email."
    )
    expect(getSummary(getProperty("Cart", "id").comment)).toMatch(/ID/)
    expect(getSummary(getProperty("Cart", "is_paid").comment)).toMatch(
      /whether/i
    )
  })

  it("only marks relations as expandable", async () => {
    const { getProperty } = await convertModels()
    const isExpandable = (model: string, name: string) =>
      getProperty(model, name).comment?.hasModifier("@expandable")

    expect(isExpandable("Cart", "items")).toBe(true)
    expect(isExpandable("Item", "cart")).toBe(true)
    expect(isExpandable("Cart", "id")).toBe(false)
  })

  it("resolves relations to their data models", async () => {
    const { project, getProperty } = await convertModels()
    const getTarget = (model: string, name: string) => {
      const type = getProperty(model, name).type as ReferenceType
      return (type.typeArguments?.[0] as ReferenceType).reflection
    }

    expect(getTarget("Cart", "items")).toBe(project.getChildByName("Item"))
    expect(getTarget("Item", "cart")).toBe(project.getChildByName("Cart"))
  })

  it("doesn't resolve relations if disabled", async () => {
    const { getProperty } = await convertModels({ resolveDmlRelations: false })
    const type = getProperty("Cart", "items").type as ReferenceType

    expect(type.typeArguments?.[0].type).not.toBe("reference")
  })

  it("adds a diagram even if the file has other variables", async () => {
    const { project } = await convertModels()

    expect(getSummary(project.comment)).toBe(
      `## Relations Overview

\`\`\`mermaid
erDiagram
\tCart ||--|{ Item : items
\tCart ||--|| Address : address
\tCart }|--|{ Tag : tags

\`\`\``
    )
  })

  it("doesn't add a diagram if disabled", async () => {
    const { project } = await convertModels({ generateDMLsDiagram: false })

    expect(getSummary(project.comment)).toBe("")
  })
})
