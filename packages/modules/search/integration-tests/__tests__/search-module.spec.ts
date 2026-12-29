import { SearchTypes } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { SearchIndex, SearchIndexSync, SearchIndexVersion } from "@models"
import { SearchIndexSeedAction } from "@types"
import { versionPhysicalName } from "../../src/utils/versions"
import {
  baseProducts,
  consumedContainers,
  consumedEvents,
  dataset,
  productIndex,
  removeProduct,
  resetDataset,
  setOnBulkSeedStart,
  touchProduct,
} from "../__fixtures__/product-index"

jest.setTimeout(120000)

type SearchService = SearchTypes.ISearchModuleService

// The startup hook seeds indexes, so the lifecycle tests re-run it to simulate
// a boot.
const boot = (service: SearchService) =>
  (service as any).onApplicationStart_() as Promise<void>

const seedPlan = (service: SearchService) =>
  (service as any).createSeedPlan_() as Promise<SearchIndexSeedAction[]>

// Migrating is public — `db:migrate` plans and executes it — but reading the
// registered definitions is not.
const migrationPlan = (service: SearchService) =>
  service.createIndexMigrationPlan()

const migrate = (
  service: SearchService,
  actions: SearchTypes.SearchIndexMigrationAction[]
) => service.executeIndexMigrationPlan(actions)

const definition = (service: SearchService, name: string) =>
  (service as any).indexes_.get(name) as
    SearchTypes.ResolvedSearchIndexDefinition | undefined

// `SearchIndex`, `SearchIndexVersion` and `SearchIndexSync` are internal to the
// module — no generated CRUD, nothing on `SearchTypes` — so the bookkeeping is
// read through the internal services the module uses itself.
const indexRecords = (service: SearchService, filters: any = {}) =>
  (service as any).context_.indexService.list(filters) as Promise<any[]>

const versionRecords = (service: SearchService, filters: any = {}) =>
  (service as any).context_.versionService.list(filters) as Promise<any[]>

const syncRecords = (service: SearchService, filters: any = {}) =>
  (service as any).context_.syncService.list(filters) as Promise<any[]>

const updateVersionRecords = (service: SearchService, input: any) =>
  (service as any).context_.versionService.update(input) as Promise<any>

const updateIndexRecords = (service: SearchService, input: any) =>
  (service as any).context_.indexService.update(input) as Promise<any>

const createSyncRecords = (service: SearchService, input: any[]) =>
  (service as any).context_.syncService.create(input) as Promise<any[]>

const softDeleteIndexRecords = (service: SearchService, ids: string[]) =>
  (service as any).context_.indexService.softDelete(ids) as Promise<any>

// The version currently serving reads for a logical index. Every version —
// including the first — has its own physical name, so this is what a raw
// provider call (rather than one going through the module service, which
// resolves this itself) has to look up.
const activeVersion = async (service: SearchService, name: string) => {
  const [record] = await indexRecords(service, { name })
  const [version] = await versionRecords(service, {
    search_index_id: record.id,
    version: record.active_version,
  })
  return version
}

const activePhysicalName = async (service: SearchService, name: string) =>
  (await activeVersion(service, name)).physical_name

// The version a migration built that hasn't gone active yet, if any.
const pendingVersion = async (service: SearchService, name: string) => {
  const [record] = await indexRecords(service, { name })
  const versions = await versionRecords(service, {
    search_index_id: record.id,
  })
  return versions
    .filter(
      (version: any) =>
        record.active_version == null || version.version > record.active_version
    )
    .sort((a: any, b: any) => b.version - a.version)[0]
}

const ids = (result: SearchTypes.SearchResult) =>
  result.hits.map((hit) => hit.id)

moduleIntegrationTestRunner<SearchService>({
  moduleName: Modules.SEARCH,
  moduleModels: [SearchIndex, SearchIndexVersion, SearchIndexSync],
  resolve: __dirname + "/../..",
  pathToMigrations: [
    __dirname + "/../../src/migrations",
    __dirname + "/../../../providers/search-postgres/src/migrations",
  ],
  moduleOptions: {
    providers: [
      {
        resolve: "@medusajs/search-postgres",
        id: "postgres",
      },
    ],
    indexes: [productIndex],
  },
  hooks: {
    // The dataset has to be in place before the module boots, because startup
    // seeds the index from it.
    beforeModuleInit: async () => {
      resetDataset()
    },
    // Indexes are created by `db:migrate`, never by the application. The startup
    // hook has already run by the time this fires, so migrate and boot again —
    // which is the order a real deploy uses.
    afterModuleInit: async (_app: any, service: SearchService) => {
      await migrate(service, await migrationPlan(service))
      await boot(service)
    },
  },
  testSuite: ({ service }) =>
    describe("Search Module", () => {
      describe("startup", () => {
        it("registers the injected index definition", () => {
          const registered = definition(service, "product")

          expect(registered).toMatchObject({
            name: "product",
            entity: "product",
            provider: "search-postgres",
            primary_key: "id",
            physical_name: "product",
          })
          expect(registered!.definition_hash).toEqual(expect.any(String))
        })

        it("returns undefined for an unknown index", () => {
          expect(definition(service, "nope")).toBeUndefined()
        })

        it("persists an index record and marks its first version ready", async () => {
          const [record] = await indexRecords(service, { name: "product" })
          expect(record).toMatchObject({ name: "product", active_version: 1 })

          const version = await activeVersion(service, "product")
          expect(version).toMatchObject({
            version: 1,
            provider: "search-postgres",
            status: "ready",
          })
        })

        it("seeds the index on first boot, because nothing was indexed yet", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
          })

          expect(result.metadata.count).toBe(3)
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("records the startup seed and its catch-up passes in the sync history", async () => {
          const syncs = await syncRecords(service, {})

          // The bulk pass, plus the catch-up passes that run before and after
          // the swap, sharing its `job_id`.
          expect(syncs).toHaveLength(3)
          expect(syncs.every((sync) => sync.status === "done")).toBe(true)
          expect(new Set(syncs.map((sync) => sync.job_id)).size).toBe(1)
          expect(syncs.find((sync) => sync.documents_synced === 3)).toBeTruthy()
          expect(syncs.every((sync) => sync.completed_at)).toBe(true)
        })

        it("lists index info with status and indexed fields", async () => {
          const infos = await service.listIndexes()

          expect(infos).toHaveLength(1)
          expect(infos[0]).toMatchObject({
            name: "product",
            entity: "product",
            provider: "search-postgres",
            status: "ready",
            last_synced_at: expect.any(Date),
          })
          expect(infos[0].fields.map((field) => field.name).sort()).toEqual(
            [
              "brand",
              "created_at",
              "description",
              "handle",
              "id",
              "min_price",
              "status",
              "tags",
              "title",
              "updated_at",
              "variants.color",
              "variants.sku",
            ].sort()
          )
          expect(
            infos[0].fields.find((field) => field.name === "title")
          ).toMatchObject({
            type: "text",
            searchable: true,
            sortable: true,
            filterable: false,
          })
        })

        it("does not seed on start when seed_on_start is false", async () => {
          const version = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: version.id },
            data: { status: "pending" },
          })
          const syncsBefore = await syncRecords(service, {})

          const moduleOptions = (service as any).moduleOptions_
          moduleOptions.seed_on_start = false
          try {
            await boot(service)
          } finally {
            delete moduleOptions.seed_on_start
          }

          expect((await activeVersion(service, "product")).status).toBe(
            "pending"
          )
          expect(await syncRecords(service, {})).toHaveLength(
            syncsBefore.length
          )

          await updateVersionRecords(service, {
            selector: { id: version.id },
            data: { status: "ready" },
          })
        })

        it("does not hold the application hook until seeding finishes", async () => {
          const index = definition(service, "product")!
          const originalSeed = index.seed

          let release!: () => void
          const hold = new Promise<void>((resolve) => {
            release = resolve
          })
          let entered!: () => void
          const enteredSeed = new Promise<void>((resolve) => {
            entered = resolve
          })
          let finished!: () => void
          const seedFinished = new Promise<void>((resolve) => {
            finished = resolve
          })

          let started = false
          index.seed = async function* (ctx) {
            started = true
            entered()
            await hold
            try {
              yield* originalSeed(ctx)
            } finally {
              finished()
            }
          }

          try {
            const version = await activeVersion(service, "product")
            await updateVersionRecords(service, {
              selector: { id: version.id },
              data: { status: "pending" },
            })

            const hook = (service as any).__hooks.onApplicationStart.call(
              service
            )

            await enteredSeed
            await hook

            const rebuilding = await activeVersion(service, "product")
            expect(rebuilding.status).toBe("building")
          } finally {
            release()
            if (started) {
              await seedFinished
            }
            index.seed = originalSeed
          }
        })

        it("logs seeding failures from the application hook instead of rejecting", async () => {
          const errorSpy = jest
            .spyOn((service as any).logger_, "error")
            .mockImplementation(() => {})

          const provider = (service as any).searchProviderService_.retrieve(
            "search-postgres"
          )

          try {
            await provider.deleteIndex({
              index: await activePhysicalName(service, "product"),
            })

            await expect(
              (service as any).__hooks.onApplicationStart.call(service)
            ).resolves.toBeUndefined()

            const deadline = Date.now() + 5000
            while (errorSpy.mock.calls.length === 0 && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 25))
            }

            expect(errorSpy).toHaveBeenCalledWith(
              expect.stringContaining(
                "[Search] Failed to seed search indexes:"
              ),
              expect.any(Error)
            )
          } finally {
            errorSpy.mockRestore()
          }
        })
      })

      describe("migration and seeding lifecycle", () => {
        // Simulates schema drift: the active version's `definition_hash` now
        // lives on `SearchIndexVersion`, not `SearchIndex`.
        const stale = async () => {
          const version = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: version.id },
            data: { definition_hash: "stale" },
          })
        }

        it("does not create an index at startup, which is a migration's job", async () => {
          const [record] = await indexRecords(service, { name: "product" })
          await softDeleteIndexRecords(service, [record.id])

          expect(await indexRecords(service, {})).toHaveLength(0)

          await boot(service)

          // Still nothing. An index that was never migrated is left alone rather
          // than conjured into existence by a booting app.
          expect(await indexRecords(service, {})).toHaveLength(0)
          expect(await seedPlan(service)).toEqual([])
        })

        it("plans nothing once everything is up to date", async () => {
          expect(await migrationPlan(service)).toEqual([
            {
              action: "noop",
              index: "product",
              physical_name: "product_v1",
              definition_hash: definition(service, "product")!.definition_hash,
            },
          ])

          expect(await seedPlan(service)).toEqual([])
        })

        it("plans a new version on schema drift", async () => {
          await stale()

          const registered = definition(service, "product")!
          const [action] = await migrationPlan(service)

          expect(action).toEqual({
            action: "migrate",
            index: "product",
            physical_name: versionPhysicalName(registered, 2),
            definition_hash: registered.definition_hash,
            version: 2,
            active_physical_name: "product_v1",
            active_definition_hash: "stale",
            provider: "search-postgres",
          })
        })

        it("keeps the active version ready while a new one is built", async () => {
          await stale()

          await migrate(service, await migrationPlan(service))

          // The replacement stands beside the active version, so it stays
          // ready and unswapped until the seed makes the new one active.
          const version = await activeVersion(service, "product")
          expect(version.status).toBe("ready")
          expect(version.definition_hash).toBe("stale")
        })

        it("finishes a schema migration on the next boot", async () => {
          await stale()
          await migrate(service, await migrationPlan(service))

          const registered = definition(service, "product")!
          const pending = await pendingVersion(service, "product")
          expect(await seedPlan(service)).toEqual([
            {
              index: "product",
              target_version: expect.objectContaining({ id: pending.id }),
              swap: true,
              reason: "schema_changed",
            },
          ])

          await boot(service)

          const version = await activeVersion(service, "product")

          expect(version.definition_hash).toBe(registered.definition_hash)
          expect(version.status).toBe("ready")

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("reseeds an index that lost its data even though the record says ready", async () => {
          // An engine wiped underneath us: the record is untouched and
          // correct, the index holds nothing.
          await service.deleteDocuments({
            index: "product",
            filters: { id: ["prod_1", "prod_2", "prod_3"] },
          })

          const emptied = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(emptied.metadata.count).toBe(0)

          const active = await activeVersion(service, "product")
          expect(await seedPlan(service)).toEqual([
            {
              index: "product",
              target_version: expect.objectContaining({ id: active.id }),
              swap: false,
              reason: "index_empty",
            },
          ])

          await boot(service)

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("cleans up the previous provider's version once a new one takes over", async () => {
          const previous = {
            identifier: "search-previous",
            deleteIndex: jest.fn().mockResolvedValue({
              index: "product_v1",
              status: "succeeded",
            }),
            listIndexes: jest.fn().mockResolvedValue([]),
          }
          ;(service as any).searchProviderService_.providers_.set(
            "search-previous",
            previous
          )

          const active = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: active.id },
            data: { provider: "search-previous" },
          })

          const plan = await migrationPlan(service)
          expect(plan).toEqual([
            expect.objectContaining({
              action: "migrate",
              previous_provider: "search-previous",
              provider: "search-postgres",
            }),
          ])

          await migrate(service, plan)

          // Version 1, on the old provider, is still active — nothing to
          // clean up until the new version takes over.
          expect(previous.deleteIndex).not.toHaveBeenCalled()

          const [migrated] = await indexRecords(service, { name: "product" })
          expect(migrated.active_version).toBe(1)

          await boot(service)

          const seeded = await activeVersion(service, "product")
          expect(seeded.provider).toBe("search-postgres")
          expect(seeded.status).toBe("ready")

          // Still not cleaned up: that's the next migration's job, not the seed's.
          expect(previous.deleteIndex).not.toHaveBeenCalled()

          await migrate(service, await migrationPlan(service))

          expect(previous.deleteIndex).toHaveBeenCalledWith({
            index: "product_v1",
          })
        })

        describe("when a definition is removed", () => {
          // The registry the module planned from is the live one, so taking a
          // definition out of it is what removing its file amounts to.
          const undeclare = (name: string) => {
            const registered = definition(service, name)!
            ;(service as any).indexes_.delete(name)
            return registered
          }

          const physicalNames = async () => {
            const provider = (service as any).searchProviderService_.retrieve(
              "search-postgres"
            )
            return (await provider.listIndexes())
              .map((info: SearchTypes.SearchIndexInfo) => info.name)
              .sort()
          }

          it("plans a drop for it", async () => {
            undeclare("product")

            expect(await migrationPlan(service)).toEqual([
              {
                action: "drop",
                index: "product",
                physical_names: ["product_v1"],
              },
            ])
          })

          it("removes the index, its versions and its record", async () => {
            undeclare("product")

            await migrate(service, await migrationPlan(service))

            expect(await physicalNames()).toEqual([])
            expect(await indexRecords(service, {})).toEqual([])
            expect(await versionRecords(service, {})).toEqual([])

            // Nothing left to plan or seed, rather than a record that keeps
            // coming back.
            expect(await migrationPlan(service)).toEqual([])
            expect(await seedPlan(service)).toEqual([])
          })

          it("takes every version, not just the one serving reads", async () => {
            await service.reindex()
            expect(await physicalNames()).toEqual(["product_v1", "product_v2"])

            undeclare("product")
            await migrate(service, await migrationPlan(service))

            expect(await physicalNames()).toEqual([])
          })

          it("builds the index again when the definition comes back", async () => {
            const registered = undeclare("product")

            await migrate(service, await migrationPlan(service))
            ;(service as any).indexes_.set("product", registered)

            await migrate(service, await migrationPlan(service))
            await boot(service)

            // A fresh record and a fresh version 1 — the dropped ones are soft
            // deleted, so neither name collides with what is being built.
            const [record] = await indexRecords(service, { name: "product" })
            expect(record.active_version).toBe(1)
            expect(await physicalNames()).toEqual(["product_v1"])

            const result = await service.search({
              entity: "product",
              fields: ["id"],
            })
            expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
          })

          it("keeps the record when the provider that holds it is gone", async () => {
            const warn = jest.spyOn((service as any).logger_, "warn")
            const version = await activeVersion(service, "product")

            await updateVersionRecords(service, {
              selector: { id: version.id },
              data: { provider: "search-gone" },
            })
            undeclare("product")

            await migrate(service, await migrationPlan(service))

            expect(warn).toHaveBeenCalledWith(
              expect.stringContaining("search-gone")
            )

            // Left standing on purpose: dropping the record would strand the
            // physical index with nothing pointing at it.
            expect(await indexRecords(service, {})).toHaveLength(1)
            expect(await migrationPlan(service)).toEqual([
              {
                action: "drop",
                index: "product",
                physical_names: ["product_v1"],
              },
            ])

            warn.mockRestore()
          })
        })

        it("still migrates when the previous provider is no longer registered", async () => {
          const warn = jest.spyOn((service as any).logger_, "warn")

          const active = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: active.id },
            data: { provider: "search-gone" },
          })

          await migrate(service, await migrationPlan(service))
          await boot(service)

          // The stale, gone-provider version is what the warning is about —
          // it only surfaces once a migration tries to clean it up.
          await migrate(service, await migrationPlan(service))

          expect(warn).toHaveBeenCalledWith(
            expect.stringContaining("search-gone")
          )

          const seeded = await activeVersion(service, "product")
          expect(seeded.provider).toBe("search-postgres")

          warn.mockRestore()
        })

        it("leaves index creation to migrations", async () => {
          const provider = (service as any).searchProviderService_.retrieve(
            "search-postgres"
          )

          await provider.deleteIndex({
            index: await activePhysicalName(service, "product"),
          })

          // Nothing creates the index on the way to seeding it, so the seed
          // fails against the engine rather than papering over a migration
          // that never ran.
          await expect(boot(service)).rejects.toThrow(
            /has no index "product_v1"/
          )
          expect(await provider.listIndexes()).toEqual([])
        })

        it("seeds an index that was created but never filled", async () => {
          const version = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: version.id },
            data: { status: "pending" },
          })

          expect(await seedPlan(service)).toEqual([
            {
              index: "product",
              target_version: expect.objectContaining({ id: version.id }),
              swap: false,
              reason: "index_created",
            },
          ])
        })

        it("retries an index whose last seed failed", async () => {
          const version = await activeVersion(service, "product")
          await updateVersionRecords(service, {
            selector: { id: version.id },
            data: { status: "error" },
          })

          expect(await seedPlan(service)).toEqual([
            {
              index: "product",
              target_version: expect.objectContaining({ id: version.id }),
              swap: false,
              reason: "last_run_failed",
            },
          ])

          await boot(service)

          const after = await activeVersion(service, "product")
          expect(after.status).toBe("ready")
        })

        it("is idempotent across repeated boots", async () => {
          const before = await syncRecords(service, {})

          await boot(service)
          await boot(service)

          // Nothing needed doing, so no new sync runs were recorded.
          expect(await syncRecords(service, {})).toHaveLength(before.length)
        })
      })

      describe("free-text search", () => {
        it("matches on searchable fields and scores by relevance", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "running" },
            search_options: { include_score: true },
          })

          expect(ids(result).sort()).toEqual(["prod_1", "prod_2"])
          expect(result.hits[0].score).toEqual(expect.any(Number))
        })

        it("takes the free-text query from `filters.q`", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "wool" },
          })

          expect(ids(result)).toEqual(["prod_3"])
        })

        it("matches on a field that is never returned", async () => {
          // `description` is `retrievable: false`, so nothing asks for it back —
          // but it is indexed, so it still matches.
          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "breathable" },
          })

          expect(ids(result)).toEqual(["prod_1"])
          expect(result.hits[0].document).toEqual({
            id: "prod_1",
            title: "Red running shoe",
          })
        })

        it("returns exactly the fields it is given", async () => {
          // Narrowing to what the index can serve is `query.search`'s job, so the
          // module projects the list as-is rather than filtering it again.
          const result = await service.search({
            entity: "product",
            fields: ["id", "brand"],
            filters: { q: "breathable" },
          })

          expect(Object.keys(result.hits[0].document).sort()).toEqual([
            "brand",
            "id",
          ])
        })

        it("matches nested searchable fields", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "SHIRT-BLUE-M" },
          })

          expect(ids(result)).toEqual(["prod_2"])
        })

        it("restricts matching to the given attributes", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "breathable" },
            search_options: { attributes_to_search_on: ["title"] },
          })

          expect(result.hits).toHaveLength(0)
        })

        it("ignores highlighting and typo tolerance when there is no text query", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { status: "published" },
            search_options: { highlight: true, typo_tolerance: true },
          })

          expect(ids(result).sort()).toEqual(["prod_1", "prod_2"])
        })
      })

      describe("filtering", () => {
        it("filters on an exact keyword value", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { status: "published" },
          })

          expect(ids(result).sort()).toEqual(["prod_1", "prod_2"])
        })

        it("does not leak token matches into keyword filters", async () => {
          // `title` is tokenized for matching; `handle` is an exact keyword.
          // A partial value must not match.
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { handle: "red-running" },
          })

          expect(result.hits).toHaveLength(0)
        })

        it("supports $in, $ne and $nin on keywords", async () => {
          const inResult = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { id: { $in: ["prod_1", "prod_3"] } },
          })
          expect(ids(inResult).sort()).toEqual(["prod_1", "prod_3"])

          const neResult = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { status: { $ne: "draft" } },
          })
          expect(ids(neResult).sort()).toEqual(["prod_1", "prod_2"])

          const ninResult = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { brand: { $nin: ["acme"] } },
          })
          expect(ids(ninResult)).toEqual(["prod_2"])
        })

        it("supports numeric comparisons and ranges", async () => {
          const gte = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { min_price: { $gte: 100 } },
          })
          expect(ids(gte).sort()).toEqual(["prod_1", "prod_3"])

          const range = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { min_price: { $gte: 60, $lte: 150 } },
          })
          expect(ids(range)).toEqual(["prod_1"])
        })

        it("filters on dates", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: {
              created_at: { $gte: new Date("2026-02-15T00:00:00.000Z") },
            },
          })

          expect(ids(result)).toEqual(["prod_3"])
        })

        it("supports $overlaps and $contains on arrays", async () => {
          const overlaps = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { tags: { $overlaps: ["hat", "shirt"] } },
          })
          expect(ids(overlaps).sort()).toEqual(["prod_2", "prod_3"])

          const contains = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { tags: { $contains: ["shoe", "sport"] } },
          })
          expect(ids(contains)).toEqual(["prod_1"])
        })

        it("filters on a nested field", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { "variants.color": "olive" },
          })

          expect(ids(result)).toEqual(["prod_3"])
        })

        it("does not correlate predicates across array elements", async () => {
          // prod_3 has a green S and an olive L. On a `flattened` provider both
          // predicates match the product, not a single variant. Asserting the
          // documented behaviour rather than the desired one.
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: {
              $and: [
                { "variants.color": "green" },
                { "variants.sku": "HAT-GREEN-L" },
              ],
            },
          })

          expect(ids(result)).toEqual(["prod_3"])
        })

        it("combines a term with filters", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "running", min_price: { $lte: 60 } },
          })

          expect(ids(result)).toEqual(["prod_2"])
        })
      })

      describe("sorting and pagination", () => {
        it("sorts by a numeric field", async () => {
          const asc = await service.search({
            entity: "product",
            fields: ["id"],
            pagination: { order: { min_price: "ASC" } },
          })
          expect(ids(asc)).toEqual(["prod_2", "prod_1", "prod_3"])

          const desc = await service.search({
            entity: "product",
            fields: ["id"],
            pagination: { order: { min_price: "DESC" } },
          })
          expect(ids(desc)).toEqual(["prod_3", "prod_1", "prod_2"])
        })

        it("sorts by a date", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            pagination: { order: { created_at: "DESC" } },
          })

          expect(ids(result)).toEqual(["prod_3", "prod_2", "prod_1"])
        })

        it("paginates while reporting the full count", async () => {
          const page = await service.search({
            entity: "product",
            fields: ["id"],
            pagination: { skip: 1, take: 1, order: { min_price: "ASC" } },
          })

          expect(ids(page)).toEqual(["prod_1"])
          expect(page.metadata).toMatchObject({
            skip: 1,
            take: 1,
            count: 3,
          })
        })
      })

      describe("faceting", () => {
        it("returns value facets over the filtered result set", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { status: "published" },
            search_options: { facets: ["brand", "tags"] },
          })

          expect(result.facets!.brand).toEqual({
            type: "value",
            values: expect.arrayContaining([
              { value: "acme", count: 1 },
              { value: "borg", count: 1 },
            ]),
          })
          expect(
            (result.facets!.tags as any).values.find(
              (v: any) => v.value === "sport"
            )
          ).toEqual({ value: "sport", count: 2 })
        })

        it("returns range facets with the requested keys", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            search_options: {
              facets: [
                {
                  field: "min_price",
                  type: "range",
                  ranges: [
                    { key: "cheap", from: 0, to: 99 },
                    { key: "premium", from: 100, to: 1000 },
                  ],
                },
              ],
            },
          })

          expect(result.facets!.min_price).toEqual({
            type: "range",
            ranges: [
              { key: "cheap", from: 0, to: 99, count: 1 },
              { key: "premium", from: 100, to: 1000, count: 2 },
            ],
          })
        })

        it("computes disjunctive facets ignoring the field's own filter", async () => {
          const conjunctive = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { brand: "acme" },
            search_options: { facets: ["brand"] },
          })

          // With the filter applied, only the selected brand is counted.
          expect((conjunctive.facets!.brand as any).values).toEqual([
            { value: "acme", count: 2 },
          ])

          const disjunctive = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { brand: "acme" },
            search_options: { facets: ["brand"], disjunctive_facets: true },
          })

          // The hits stay filtered...
          expect(ids(disjunctive).sort()).toEqual(["prod_1", "prod_3"])
          // ...but the facet shows the siblings a storefront needs.
          expect(
            (disjunctive.facets!.brand as any).values.sort((a: any, b: any) =>
              a.value < b.value ? -1 : 1
            )
          ).toEqual([
            { value: "acme", count: 2 },
            { value: "borg", count: 1 },
          ])
        })
      })

      describe("document writes", () => {
        it("upserts and finds new documents", async () => {
          await service.upsertDocuments({
            index: "product",
            documents: [
              {
                id: "prod_4",
                title: "Yellow rain jacket",
                handle: "yellow-rain-jacket",
                description: "Keeps the rain out",
                status: "published",
                brand: "acme",
                min_price: 300,
                created_at: new Date("2026-04-01T00:00:00.000Z"),
                tags: ["jacket"],
                variants: [{ sku: "JACKET-YELLOW-M", color: "yellow" }],
              },
            ],
          })

          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "jacket" },
          })

          expect(ids(result)).toEqual(["prod_4"])
          expect(result.hits[0].document).toMatchObject({
            title: "Yellow rain jacket",
          })
        })

        it("returns the write's task rather than waiting on it", async () => {
          const task = await service.upsertDocuments({
            index: "product",
            documents: [{ ...baseProducts[0], id: "prod_task" }],
          })

          // Whether to block on this is the caller's decision, not the module's.
          expect(task).toMatchObject({
            index: await activePhysicalName(service, "product"),
          })
          expect(task.status).toEqual(
            expect.stringMatching(/^(enqueued|processing|succeeded)$/)
          )
        })

        it("overwrites an existing document", async () => {
          await service.upsertDocuments({
            index: "product",
            documents: [{ ...baseProducts[0], title: "Crimson walking shoe" }],
          })

          const stale = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "running" },
          })
          expect(ids(stale)).toEqual(["prod_2"])

          const fresh = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "crimson" },
          })
          expect(ids(fresh)).toEqual(["prod_1"])
        })

        it("deletes documents by id, which is a filter on the primary key", async () => {
          await service.deleteDocuments({
            index: "product",
            filters: { id: ["prod_1"] },
          })

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })

          expect(ids(result).sort()).toEqual(["prod_2", "prod_3"])
          expect(result.metadata.count).toBe(2)
        })

        it("round-trips a document without losing its shape", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id", "created_at", "tags", "variants.sku"],
            filters: { id: "prod_1" },
          })

          expect(result.hits[0].document).toEqual({
            id: "prod_1",
            created_at: baseProducts[0].created_at.toISOString(),
            tags: ["shoe", "sport"],
            // Arrays of objects are collapsed for indexing, not for reads.
            variants: [{ sku: "SHOE-RED-41" }, { sku: "SHOE-RED-42" }],
          })
        })

        it("deletes documents by any filter, not just by id", async () => {
          await service.deleteDocuments({
            index: "product",
            filters: { status: "published" },
          })

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })

          expect(ids(result)).toEqual(["prod_3"])
        })

        it("refuses an unfiltered delete rather than emptying the index", async () => {
          await expect(
            service.deleteDocuments({ index: "product", filters: {} })
          ).rejects.toThrow(/requires filters/)
        })

        it("rejects writes to an unknown index", async () => {
          await expect(
            service.upsertDocuments({ index: "nope", documents: [{ id: "x" }] })
          ).rejects.toThrow(/No search index registered for "nope"/)
        })
      })

      describe("event ingestion", () => {
        const ingest = (name: string, id: string) =>
          service.ingest({ name, data: { id } } as any)

        const found = async (q: string) =>
          ids(
            await service.search({
              entity: "product",
              fields: ["id"],
              filters: { q },
            })
          )

        it("indexes a document the event says was created", async () => {
          dataset.products.push({
            ...baseProducts[0],
            id: "prod_4",
            title: "Yellow rain jacket",
            handle: "yellow-rain-jacket",
          })

          const tasks = await ingest("product.created", "prod_4")

          expect(tasks).toEqual([
            expect.objectContaining({ status: "succeeded" }),
          ])
          expect(await found("jacket")).toEqual(["prod_4"])
        })

        it("routes the event to the index that declared it", async () => {
          await ingest("product.updated", "prod_1")

          expect(consumedEvents).toEqual([
            { event: "product.updated", index: "product" },
          ])
        })

        it("hands consume the logger", async () => {
          await ingest("product.updated", "prod_1")

          expect(consumedContainers).toHaveLength(1)
          expect(consumedContainers[0].logger).toBe((service as any).logger_)
        })

        it("reindexes the document an update points at, in place", async () => {
          const product = dataset.products.find((p) => p.id === "prod_1")!
          product.title = "Crimson trail runner"

          await ingest("product.updated", "prod_1")

          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "crimson" },
          })

          expect(result.hits).toEqual([
            expect.objectContaining({
              id: "prod_1",
              document: expect.objectContaining({
                title: "Crimson trail runner",
              }),
            }),
          ])

          // Replaced rather than added beside the old document.
          const all = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(all.metadata.count).toBe(3)
        })

        it("removes the document an event says was deleted", async () => {
          await ingest("product.deleted", "prod_1")

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })

          expect(ids(result).sort()).toEqual(["prod_2", "prod_3"])
        })

        // The bus only promises at-least-once, so twice must look like once.
        it("is idempotent under a redelivered event", async () => {
          const product = dataset.products.find((p) => p.id === "prod_2")!
          product.title = "Azure running shirt"

          await ingest("product.updated", "prod_2")
          await ingest("product.updated", "prod_2")

          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "azure" },
          })

          expect(ids(result)).toEqual(["prod_2"])
          expect(result.metadata.count).toBe(1)
        })

        it("does nothing for an event no index declared", async () => {
          const tasks = await ingest("order.placed", "order_1")

          expect(tasks).toEqual([])
          expect(consumedEvents).toEqual([])
        })

        it("writes nothing when the entity is already gone", async () => {
          const tasks = await ingest("product.created", "prod_missing")

          expect(tasks).toEqual([])
          expect(await found("shoe")).toEqual(["prod_1"])
        })

        it("propagates a write failure, so the event is redelivered", async () => {
          const provider = (service as any).searchProviderService_.retrieve(
            "search-postgres"
          )
          const upsert = jest
            .spyOn(provider, "upsertDocuments")
            .mockResolvedValue({
              index: "product",
              status: "failed",
              error: { message: "engine unavailable" },
            })

          await expect(ingest("product.updated", "prod_1")).rejects.toThrow(
            /engine unavailable/
          )

          upsert.mockRestore()
        })
      })

      describe("reindexing", () => {
        it("rebuilds from the seed into a new version and makes it active", async () => {
          dataset.products = [
            { ...baseProducts[0], title: "Scarlet trail shoe" },
            ...baseProducts.slice(1),
          ]

          const { job_id, indexes } = await service.reindex()

          expect(indexes).toEqual(["product"])
          expect(job_id).toEqual(expect.any(String))

          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "scarlet" },
          })
          expect(ids(result)).toEqual(["prod_1"])
        })

        it("keeps the index searchable and the new version ready after a rebuild", async () => {
          await service.reindex()

          const version = await activeVersion(service, "product")
          expect(version.status).toBe("ready")
          expect(version.version).toBe(2)

          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "running" },
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2"])
        })

        it("moves last_synced_at forward when a rebuild finishes", async () => {
          const [before] = await service.listIndexes()

          await service.reindex()

          const [after] = await service.listIndexes()
          expect(after.last_synced_at!.getTime()).toBeGreaterThan(
            before.last_synced_at!.getTime()
          )
        })

        it("appends a row per run instead of overwriting", async () => {
          await service.reindex()
          await service.reindex()

          const syncs = await syncRecords(service, {})

          // One run from startup plus the two reindexes above, each made up
          // of a bulk pass and two catch-up passes sharing its `job_id`.
          expect(syncs).toHaveLength(9)
          expect(syncs.every((sync) => sync.status === "done")).toBe(true)
          expect(new Set(syncs.map((sync) => sync.job_id)).size).toBe(3)
        })

        it("drops the versions a rebuild takes out of rotation", async () => {
          const provider = (service as any).searchProviderService_.retrieve(
            "search-postgres"
          )
          const physicalNames = async () =>
            (await provider.listIndexes())
              .map((info: SearchTypes.SearchIndexInfo) => info.name)
              .sort()

          expect(await physicalNames()).toEqual(["product_v1"])

          await service.reindex()

          // Version 1 served reads while version 2 was built, so it is still
          // standing right after the swap — long enough for another instance's
          // active-version cache to catch up.
          expect(await physicalNames()).toEqual(["product_v1", "product_v2"])

          await service.reindex()

          // ...and goes as the next rebuild starts, so what is left is the
          // version serving reads and the one it took over from, rather than a
          // physical index per rebuild.
          expect(await physicalNames()).toEqual(["product_v2", "product_v3"])

          const [record] = await indexRecords(service, { name: "product" })
          expect(record.active_version).toBe(3)

          const versions = await versionRecords(service, {
            search_index_id: record.id,
          })
          expect(
            versions.map((version: any) => version.version).sort()
          ).toEqual([2, 3])

          // Dropping the old versions leaves the index itself untouched.
          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("reindexes a subset in place and records the filters used", async () => {
          dataset.products = [
            { ...baseProducts[0], title: "Scarlet trail shoe" },
            ...baseProducts.slice(1),
          ]

          await service.reindex({ filters: { ids: ["prod_1"] } })

          // The filtered product is updated...
          const updated = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "scarlet" },
          })
          expect(ids(updated)).toEqual(["prod_1"])

          // ...and everything outside the filter survives, which is why a
          // partial run must never swap.
          const all = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(all).sort()).toEqual(["prod_1", "prod_2", "prod_3"])

          const syncs = await syncRecords(service, {})
          const partial = syncs.find((sync) => sync.filters !== null)

          expect(partial).toMatchObject({
            status: "done",
            documents_synced: 1,
            filters: { ids: ["prod_1"] },
          })
          expect(partial!.last_key).toBe("prod_1")
        })

        it("reindexes a subset in place using a since cursor, without swapping or catching up", async () => {
          resetDataset()

          const activeBefore = await activePhysicalName(service, "product")
          const since = new Date()
          touchProduct("prod_1", { title: "Scarlet trail shoe" })

          const { job_id } = await service.reindex({ since })

          // Only the document that changed since the cursor is updated...
          const updated = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "scarlet" },
          })
          expect(ids(updated)).toEqual(["prod_1"])

          // ...everything else survives, because a `since`-scoped run never
          // swaps in a version that only holds that slice.
          const all = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(all).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
          expect(await activePhysicalName(service, "product")).toBe(
            activeBefore
          )

          // ...and it's already a caller-scoped run, so no catch-up pass
          // follows it — one sync row, not two.
          const syncs = await syncRecords(service, { job_id })
          expect(syncs).toHaveLength(1)
        })

        it("leaves an interrupted full run's cursor for that run to resume", async () => {
          resetDataset()

          const version = await activeVersion(service, "product")

          // Stands in for a full in-place rebuild that died mid-stream: the row
          // is still processing, and its `last_key` is where it got to.
          const [interrupted] = await createSyncRecords(service, [
            {
              search_index_version_id: version.id,
              job_id: "job_interrupted",
              status: "processing",
              filters: null,
              last_key: "prod_2",
              started_at: new Date(),
            },
          ])

          touchProduct("prod_1", { title: "Scarlet trail shoe" })

          await service.reindex({ since: new Date(0) })

          // A scoped run covers a different set of documents, so it neither
          // resumes from that cursor (which would skip prod_1)...
          const updated = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "scarlet" },
          })
          expect(ids(updated)).toEqual(["prod_1"])

          // ...nor cancels the run that owns it.
          const [after] = await syncRecords(service, { id: interrupted.id })
          expect(after).toMatchObject({
            status: "processing",
            last_key: "prod_2",
          })
        })

        it("closes definition drift, which is the only way a schema changes", async () => {
          const before = await activeVersion(service, "product")

          // Stand in for a deploy that changed the definition. `upsertIndex`
          // deliberately does not reconcile schemas, so a rebuild is what
          // migrates the index and clears the drift.
          await updateVersionRecords(service, {
            selector: { id: before.id },
            data: { definition_hash: "stale", status: "pending" },
          })

          await service.reindex()

          const after = await activeVersion(service, "product")
          expect(after.definition_hash).toBe(
            definition(service, "product")!.definition_hash
          )
          expect(after.status).toBe("ready")

          // The rebuild has to end up populated. An empty one would mean the
          // seed never refilled it.
          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("rebuilds in place, clearing documents the seed no longer produces", async () => {
          await service.upsertDocuments({
            index: "product",
            documents: [{ ...baseProducts[0], id: "prod_stale" }],
          })

          dataset.products = [
            { ...baseProducts[0], title: "Vermilion trail shoe" },
            ...baseProducts.slice(1),
          ]

          await service.reindex({ strategy: "in_place" })

          // `in_place` writes into the active version rather than a new one,
          // but a full (unfiltered) rebuild still clears it first, so the
          // seed's documents are refreshed...
          const refreshed = await service.search({
            entity: "product",
            fields: ["id"],
            filters: { q: "vermilion" },
          })
          expect(ids(refreshed)).toEqual(["prod_1"])

          // ...and anything the seed no longer produces is gone too.
          const all = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(all).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("rejects reindexing an unknown index", async () => {
          await expect(service.reindex({ index: "nope" })).rejects.toThrow(
            /No search index registered for "nope"/
          )
        })

        it("catches an update that landed after the bulk pass took its snapshot", async () => {
          resetDataset()
          setOnBulkSeedStart(() => {
            touchProduct("prod_1", { title: "Scarlet trail shoe" })
          })

          await service.reindex()

          const result = await service.search({
            entity: "product",
            fields: ["id", "title"],
            filters: { q: "scarlet" },
          })
          expect(ids(result)).toEqual(["prod_1"])
        })

        it("catches a delete that landed after the bulk pass took its snapshot", async () => {
          resetDataset()
          setOnBulkSeedStart(() => {
            removeProduct("prod_1")
          })

          await service.reindex()

          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_2", "prod_3"])
        })
      })

      describe("when another process swaps the active version", () => {
        // Every process caches which version serves reads, and only the one
        // that performed the swap updates its own copy.
        const missTheSwap = async () => {
          await service.search({ entity: "product", fields: ["id"] })

          await service.reindex()
          expect(await activePhysicalName(service, "product")).toBe(
            "product_v2"
          )
          ;(service as any).activeVersionCache_.set("product", {
            physical_name: "product_v1",
            provider: "search-postgres",
            version: 1,
          })
        }

        // Reads are allowed to be briefly stale, so the checks below go to
        // whichever version actually serves reads rather than the pinned one.
        const searchTheLiveVersion = async (
          filters?: Record<string, unknown>
        ) => {
          ;(service as any).activeVersionCache_.invalidate()
          return await service.search({
            entity: "product",
            fields: ["id"],
            ...(filters ? { filters } : {}),
          })
        }

        it("writes into the version serving reads, not the cached one", async () => {
          await missTheSwap()

          await service.upsertDocuments({
            index: "product",
            documents: [
              {
                ...baseProducts[0],
                id: "prod_written",
                title: "Cobalt runner",
              },
            ],
          })

          // Landing in the retired version would make the document invisible,
          // and lose it outright once that version is cleaned up.
          expect(ids(await searchTheLiveVersion({ q: "cobalt" }))).toEqual([
            "prod_written",
          ])
        })

        it("deletes from the version serving reads, not the cached one", async () => {
          await missTheSwap()

          await service.deleteDocuments({
            index: "product",
            filters: { id: ["prod_1"] },
          })

          expect(ids(await searchTheLiveVersion()).sort()).toEqual([
            "prod_2",
            "prod_3",
          ])
        })

        it("ingests an event into the version serving reads", async () => {
          await missTheSwap()

          touchProduct("prod_1", { title: "Cobalt runner" })
          await service.ingest({
            name: "product.updated",
            data: { id: "prod_1" },
          } as any)

          expect(ids(await searchTheLiveVersion({ q: "cobalt" }))).toEqual([
            "prod_1",
          ])
        })

        it("recovers a read whose cached version has since been dropped", async () => {
          await missTheSwap()

          // What a cleanup on the process that owns the swap does next.
          await (service as any).searchProviderService_
            .retrieve("search-postgres")
            .deleteIndex({ index: "product_v1" })

          // The engine reporting no such index is the signal to resolve again
          // rather than fail the search.
          const result = await service.search({
            entity: "product",
            fields: ["id"],
          })
          expect(ids(result).sort()).toEqual(["prod_1", "prod_2", "prod_3"])
        })

        it("still reports an index that genuinely has no active version", async () => {
          const [record] = await indexRecords(service, { name: "product" })
          await updateIndexRecords(service, {
            selector: { id: record.id },
            data: { active_version: null },
          })
          ;(service as any).activeVersionCache_.invalidate()

          await expect(
            service.search({ entity: "product", fields: ["id"] })
          ).rejects.toThrow(/has no active version yet/)
        })
      })

      describe("capability and definition validation", () => {
        it("forwards $or filters the engine can express", async () => {
          const result = await service.search({
            entity: "product",
            fields: ["id"],
            filters: {
              $or: [{ status: "draft" }, { brand: "borg" }],
            },
          })

          expect(ids(result).sort()).toEqual(["prod_2", "prod_3"])
        })

        it("rejects highlighting, which the provider has no support for", async () => {
          await expect(
            service.search({
              entity: "product",
              fields: ["id"],
              filters: { q: "running" },
              search_options: { highlight: { fields: ["title"] } },
            })
          ).rejects.toThrow(/does not support highlighting/)
        })

        it("rejects filtering on a field that is not filterable", async () => {
          await expect(
            service.search({
              entity: "product",
              fields: ["id"],
              filters: { title: "Red running shoe" },
            })
          ).rejects.toThrow(/Field "title" is not filterable/)
        })

        it("rejects sorting on a field that is not sortable", async () => {
          await expect(
            service.search({
              entity: "product",
              fields: ["id"],
              pagination: { order: { handle: "ASC" } },
            })
          ).rejects.toThrow(/Field "handle" is not sortable/)
        })

        it("rejects an unknown field", async () => {
          await expect(
            service.search({
              entity: "product",
              fields: ["id"],
              filters: { nope: "x" },
            })
          ).rejects.toThrow(/Unknown field "nope" used in filters/)
        })

        it("rejects searching an unknown index", async () => {
          await expect(
            service.search({ entity: "nope", fields: ["id"] })
          ).rejects.toThrow(/No search index registered for "nope"/)
        })
      })

      describe("searchMany", () => {
        it("runs several queries and preserves their order", async () => {
          const results = await service.searchMany([
            { entity: "product", fields: ["id"], filters: { q: "running" } },
            { entity: "product", fields: ["id"], filters: { status: "draft" } },
            {
              entity: "product",
              fields: ["id"],
              pagination: { order: { min_price: "DESC" }, take: 1 },
            },
          ])

          expect(results).toHaveLength(3)
          expect(ids(results[0]).sort()).toEqual(["prod_1", "prod_2"])
          expect(ids(results[1])).toEqual(["prod_3"])
          expect(ids(results[2])).toEqual(["prod_3"])
        })
      })
    }),
})
