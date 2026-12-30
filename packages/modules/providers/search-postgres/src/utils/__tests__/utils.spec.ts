import {
  assertIndexSupported,
  assertQuerySupported,
  buildFacetQuery,
  buildIndexPlan,
  extractPrimaryKeyFilter,
  keywordTsQuerySql,
  normalizeFacetRequests,
  projectIndexedDocument,
  resolveVectorField,
  sameSchema,
  sourceTextForEmbed,
  tableNameForIndex,
  toWhereClause,
  weightLabel,
} from "../index"
import { SearchTypes } from "@medusajs/framework/types"

const baseDefinition = (
  overrides: Partial<SearchTypes.ResolvedSearchIndexDefinition> = {}
): SearchTypes.ResolvedSearchIndexDefinition =>
  ({
    name: "product",
    entity: "product",
    primary_key: "id",
    provider: "search-postgres",
    physical_name: "product",
    definition_hash: "abc",
    settings: {},
    seed: async function* () {},
    fields: {
      id: { type: "keyword", filterable: true },
      title: { type: "text", searchable: { weight: 3 }, filterable: true },
      status: { type: "keyword", filterable: true, facetable: true },
      price: {
        type: "float",
        filterable: true,
        sortable: true,
        facetable: true,
      },
      tags: { type: "keyword", array: true, filterable: true, facetable: true },
      sizes: { type: "integer", array: true, filterable: true },
      deleted_at: { type: "date", filterable: true },
      variants: {
        type: "object",
        array: true,
        fields: {
          color: { type: "keyword", filterable: true },
        },
      },
    },
    ...overrides,
  }) as SearchTypes.ResolvedSearchIndexDefinition

describe("postgres search utils", () => {
  describe("buildIndexPlan", () => {
    it("flattens nested object arrays into leaf paths", () => {
      const plan = buildIndexPlan(baseDefinition())

      expect(plan.searchable).toEqual(["title"])
      expect(plan.fields.has("variants.color")).toBe(true)
      expect(plan.fields.get("variants.color")?.is_array).toBe(true)
      expect(plan.fields.get("tags")?.is_array).toBe(true)
    })

    it("reports and ignores vector fields on native", () => {
      const logger = { warn: jest.fn() } as any
      const definition = baseDefinition({
        fields: {
          id: { type: "keyword", filterable: true },
          title: { type: "text", searchable: true },
          embedding: { type: "vector", dimensions: 3 },
          meta: {
            type: "object",
            fields: { image: { type: "vector", dimensions: 3 } },
          },
        },
      })

      expect(() =>
        assertIndexSupported(definition, "native", logger)
      ).not.toThrow()

      expect(logger.warn).toHaveBeenCalledTimes(1)
      expect(logger.warn.mock.calls[0][0]).toContain(
        '"embedding", "meta.image"'
      )

      const plan = buildIndexPlan(definition, "native")
      expect(plan.vectors).toEqual([])
      expect(plan.fields.has("embedding")).toBe(false)
      expect(plan.fields.has("meta.image")).toBe(false)
      expect(plan.fields.has("title")).toBe(true)
    })

    it("does not fingerprint ignored vector fields into the schema", () => {
      const withVector = buildIndexPlan(
        baseDefinition({
          fields: {
            id: { type: "keyword", filterable: true },
            title: { type: "text", searchable: true },
            embedding: { type: "vector", dimensions: 3 },
          },
        }),
        "native"
      )
      const withoutVector = buildIndexPlan(
        baseDefinition({
          fields: {
            id: { type: "keyword", filterable: true },
            title: { type: "text", searchable: true },
          },
        }),
        "native"
      )

      expect(sameSchema(withVector, withoutVector)).toBe(true)
    })

    it("still rejects vector fields on lakebase without dimensions", () => {
      expect(() =>
        assertIndexSupported(
          baseDefinition({
            fields: {
              id: { type: "keyword", filterable: true },
              embedding: { type: "vector" },
            },
          }),
          "lakebase"
        )
      ).toThrow(/positive "dimensions"/)
    })

    it("allows vector fields on lakebase when dimensions are set", () => {
      const logger = { warn: jest.fn() } as any
      const definition = baseDefinition({
        fields: {
          id: { type: "keyword", filterable: true },
          embedding: { type: "vector", dimensions: 1536 },
        },
      })

      expect(() =>
        assertIndexSupported(definition, "lakebase", logger)
      ).not.toThrow()

      expect(logger.warn).not.toHaveBeenCalled()
      expect(buildIndexPlan(definition, "lakebase").vectors).toEqual([
        "embedding",
      ])
    })

    it("accepts the typo tolerance switch it can honour", () => {
      expect(() =>
        assertIndexSupported(
          baseDefinition({ settings: { typo_tolerance: { enabled: false } } })
        )
      ).not.toThrow()
    })

    it("ignores edit-distance thresholds, which only tune matching", () => {
      expect(() =>
        assertIndexSupported(
          baseDefinition({
            settings: {
              typo_tolerance: {
                min_word_size_for_one_typo: 6,
                min_word_size_for_two_typos: 9,
              },
            },
          })
        )
      ).not.toThrow()
    })

    it("rejects per-attribute typo tolerance opt-outs", () => {
      expect(() =>
        assertIndexSupported(
          baseDefinition({
            settings: { typo_tolerance: { disabled_on_attributes: ["title"] } },
          })
        )
      ).toThrow(/all searchable fields at once/)
    })
  })

  describe("sameSchema", () => {
    it("matches plans with identical fingerprints", () => {
      const a = buildIndexPlan(baseDefinition())
      const b = buildIndexPlan(baseDefinition())
      expect(sameSchema(a, b)).toBe(true)
    })

    it("differs when searchability changes", () => {
      const a = buildIndexPlan(baseDefinition())
      const b = buildIndexPlan(
        baseDefinition({
          fields: {
            ...baseDefinition().fields,
            title: { type: "text", filterable: true },
          },
        })
      )
      expect(sameSchema(a, b)).toBe(false)
    })
  })

  describe("projectIndexedDocument", () => {
    it("collapses array-of-object leaves and builds weighted text", () => {
      const plan = buildIndexPlan(baseDefinition())
      const projected = projectIndexedDocument(
        {
          id: "prod_1",
          title: "Red shoe",
          status: "published",
          price: 49.99,
          tags: ["sale", "new"],
          variants: [{ color: "red" }, { color: "blue" }],
        },
        plan
      )

      expect(projected.id).toBe("prod_1")
      expect(projected.indexed["variants"]).toEqual({
        color: ["red", "blue"],
      })
      expect(projected.search_text).toContain("Red shoe")
      expect(projected.weighted_parts[0].weight).toBe("A")
    })

    it("does not store client embeddings for engine-embedded fields", () => {
      const plan = buildIndexPlan(
        baseDefinition({
          fields: {
            id: { type: "keyword", filterable: true },
            title: { type: "text", searchable: true },
            embedding: {
              type: "vector",
              dimensions: 3,
              embed: true,
            },
          },
        }),
        "lakebase"
      )

      const projected = projectIndexedDocument(
        {
          id: "prod_1",
          title: "Red shoe",
          embedding: "comfortable red running shoe",
        },
        plan
      )

      expect(projected.vectors).toEqual({})
    })

    it("reads the text an embedder should encode from the vector field", () => {
      expect(
        sourceTextForEmbed({ id: "prod_1", embedding: "Red shoe" }, "embedding")
      ).toBe("Red shoe")
      expect(sourceTextForEmbed({ id: "prod_1" }, "embedding")).toBeUndefined()
      expect(() =>
        sourceTextForEmbed(
          { id: "prod_1", embedding: [0.1, 0.2, 0.3] },
          "embedding"
        )
      ).toThrow(/must be a string/)
    })
  })

  describe("toWhereClause", () => {
    it("compiles $and / $or / $not and comparisons", () => {
      const plan = buildIndexPlan(baseDefinition())
      const where = toWhereClause(
        {
          $and: [
            { status: "published" },
            {
              $or: [{ price: { $gte: 10 } }, { tags: { $overlaps: ["sale"] } }],
            },
            { $not: { status: "draft" } },
          ],
        },
        plan
      )

      expect(where?.sql).toContain("OR")
      expect(where?.sql).toContain("NOT")
      expect(where?.sql).toContain(`"indexed" @>`)
      expect(where?.params).toEqual(
        expect.arrayContaining([
          JSON.stringify({ status: "published" }),
          10,
          JSON.stringify({ tags: ["sale"] }),
          JSON.stringify({ status: "draft" }),
        ])
      )
    })

    it("treats bare equality on an array field as membership", () => {
      const plan = buildIndexPlan(baseDefinition())
      const where = toWhereClause({ tags: "sale" }, plan)

      expect(where?.sql).toBe(`"indexed" @> ?::jsonb`)
      expect(where?.params).toEqual([JSON.stringify({ tags: ["sale"] })])
    })

    it("keeps numeric array values numeric in containment", () => {
      const plan = buildIndexPlan(baseDefinition())
      const where = toWhereClause({ sizes: { $in: [38, 40] } }, plan)

      expect(where?.sql).toBe(
        `("indexed" @> ?::jsonb OR "indexed" @> ?::jsonb)`
      )
      expect(where?.params).toEqual([
        JSON.stringify({ sizes: [38] }),
        JSON.stringify({ sizes: [40] }),
      ])
    })

    it("compiles nested paths into nested containment documents", () => {
      const plan = buildIndexPlan(baseDefinition())
      const where = toWhereClause({ "variants.color": "red" }, plan)

      expect(where?.params).toEqual([
        JSON.stringify({ variants: { color: ["red"] } }),
      ])
    })

    it("parenthesizes $exists so it cannot escape the conjunction", () => {
      const plan = buildIndexPlan(baseDefinition())
      const where = toWhereClause(
        { status: "published", deleted_at: { $exists: false } },
        plan
      )

      const [, existsPart] = where!.sql.split(" AND ")
      expect(existsPart.startsWith("(")).toBe(true)
      expect(existsPart.endsWith(")")).toBe(true)
      expect(existsPart).toContain("IS NULL OR")
    })

    it("casts date filter values from Date, ISO string, or epoch ms", () => {
      const plan = buildIndexPlan(baseDefinition())
      const iso = "2026-12-01T00:00:00Z"
      const epoch = Date.parse(iso)

      for (const value of [new Date(iso), iso, epoch, String(epoch)]) {
        const where = toWhereClause({ deleted_at: { $gte: value } }, plan)
        expect(where?.params).toEqual([epoch])
      }
    })

    it("keeps small epoch values as-is instead of reading them as dates", () => {
      const plan = buildIndexPlan(baseDefinition())

      // `Date.parse("0")` and `Date.parse("2024")` succeed as month/year.
      for (const value of [0, "0", 1, "1", 2024, "2024"]) {
        const where = toWhereClause({ deleted_at: { $gte: value } }, plan)
        expect(where?.params).toEqual([Number(value)])
      }
    })

    it("rejects unparseable date filter values", () => {
      const plan = buildIndexPlan(baseDefinition())
      expect(() =>
        toWhereClause({ deleted_at: { $gte: "not-a-date" } }, plan)
      ).toThrow(/Cannot cast/)
    })

    it("rejects range operators on array fields", () => {
      const plan = buildIndexPlan(baseDefinition())
      expect(() => toWhereClause({ tags: { $gt: "a" } }, plan)).toThrow(
        /array field/
      )
    })
  })

  describe("buildFacetQuery", () => {
    it("binds range bounds ahead of the filter params", () => {
      const plan = buildIndexPlan(baseDefinition())
      const [request] = normalizeFacetRequests(
        [
          {
            field: "price",
            type: "range",
            ranges: [
              { key: "low", from: 0, to: 50 },
              { key: "high", from: 50 },
            ],
          },
        ],
        plan
      )

      const query = buildFacetQuery({
        table: "search_pg_product",
        whereSql: `"indexed" @> ?::jsonb`,
        whereParams: [JSON.stringify({ status: "published" })],
        request,
        plan,
      })

      // SELECT-list placeholders come first in the SQL text.
      expect(query.params).toEqual([
        0,
        50,
        50,
        JSON.stringify({ status: "published" }),
      ])
    })
  })

  describe("extractPrimaryKeyFilter", () => {
    it("recognises id membership", () => {
      const plan = buildIndexPlan(baseDefinition())
      expect(extractPrimaryKeyFilter({ id: ["a", "b"] }, plan)).toEqual([
        "a",
        "b",
      ])
      expect(
        extractPrimaryKeyFilter({ id: { $in: ["a"] }, status: "x" }, plan)
      ).toBeUndefined()
    })
  })

  describe("resolveVectorField", () => {
    const vectorPlan = buildIndexPlan(
      baseDefinition({
        fields: {
          id: { type: "keyword", filterable: true },
          embedding: { type: "vector", dimensions: 3 },
        },
      }),
      "lakebase"
    )

    it("infers the field when the index has a single vector field", () => {
      expect(resolveVectorField({ value: [0.1, 0.2, 0.3] }, vectorPlan)).toBe(
        "embedding"
      )
    })

    it("requires field when more than one vector is declared", () => {
      const multi = buildIndexPlan(
        baseDefinition({
          fields: {
            id: { type: "keyword", filterable: true },
            embedding: { type: "vector", dimensions: 3 },
            image: { type: "vector", dimensions: 3 },
          },
        }),
        "lakebase"
      )

      expect(() =>
        resolveVectorField({ value: [0.1, 0.2, 0.3] }, multi)
      ).toThrow(/more than one vector field/)
      expect(
        resolveVectorField({ field: "image", value: [0.1, 0.2, 0.3] }, multi)
      ).toBe("image")
    })
  })

  describe("helpers", () => {
    it("maps weights and sanitises table names", () => {
      expect(weightLabel({ weight: 3 })).toBe("A")
      expect(weightLabel(true)).toBe("D")
      expect(tableNameForIndex("Product Index")).toBe("search_pg_product_index")
    })

    it("rejects unsupported query options", () => {
      expect(() =>
        assertQuerySupported({
          index: baseDefinition(),
          q: "red",
          attributes_to_retrieve: ["id"],
          search_options: { highlight: { fields: ["title"] } },
        })
      ).toThrow(/highlight/)

      expect(() =>
        assertQuerySupported({
          index: baseDefinition(),
          attributes_to_retrieve: ["id"],
          search_options: { highlight: true, typo_tolerance: true },
        })
      ).not.toThrow()

      expect(() =>
        assertQuerySupported(
          {
            index: baseDefinition(),
            attributes_to_retrieve: ["id"],
            search_options: {
              vector: { field: "embedding", value: [0.1, 0.2] },
            },
          },
          "native"
        )
      ).toThrow(/lakebase/)

      expect(() =>
        assertQuerySupported({
          index: baseDefinition(),
          attributes_to_retrieve: ["id"],
          search_options: { match_strategy: "last" },
        })
      ).not.toThrow()

      expect(() =>
        assertQuerySupported({
          index: baseDefinition(),
          attributes_to_retrieve: ["id"],
          search_options: { match_strategy: "any" },
        })
      ).not.toThrow()
    })

    it("builds a prefix tsquery for match_strategy last", () => {
      expect(keywordTsQuerySql("medusa_search_english")).toBe(
        `plainto_tsquery('medusa_search_english', ?)`
      )
      expect(keywordTsQuerySql("medusa_search_english", "any")).toBe(
        `replace(plainto_tsquery('medusa_search_english', ?)::text, ' & ', ' | ')::tsquery`
      )
      expect(keywordTsQuerySql("medusa_search_english", "last")).toBe(
        `regexp_replace(plainto_tsquery('medusa_search_english', ?)::text, '''([^'']+)''$', '''\\1'':*')::tsquery`
      )
    })
  })
})
