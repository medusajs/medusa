import { MikroORM } from "@medusajs/deps/mikro-orm/core"
import {
  defineConfig,
  SqlEntityManager,
} from "@medusajs/deps/mikro-orm/postgresql"
import { dropDatabase } from "pg-god"
import { mikroOrmUpdateDeletedAtRecursively } from "../../utils"
import {
  createSqlCapture,
  getDatabaseURL,
  pgGodCredentials,
  SqlCapture,
} from "../__fixtures__/database"
import {
  CascadeChildEntity,
  CascadeGrandChildEntity,
  CascadeParentEntity,
  DeepRecursiveEntity1,
  DeepRecursiveEntity2,
  DeepRecursiveEntity3,
  DeepRecursiveEntity4,
  Entity1,
  Entity2,
  InternalCircularDependencyEntity1,
  MultipleRelationsChild1,
  MultipleRelationsChild2,
  MultipleRelationsParent,
  RecursiveEntity1,
  RecursiveEntity2,
} from "../__fixtures__/utils"

jest.setTimeout(30000)

const dbName = "mikroorm-utils-integration-1"

jest.mock("@medusajs/deps/mikro-orm/core", () => ({
  ...jest.requireActual("@medusajs/deps/mikro-orm/core"),
  wrap: jest.fn().mockImplementation((entity) => ({
    ...entity,
    init: jest.fn().mockResolvedValue(entity),
    __helper: {
      isInitialized: jest.fn().mockReturnValue(true),
    },
  })),
}))

describe("mikroOrmUpdateDeletedAtRecursively", () => {
  describe("using circular cascading", () => {
    let orm!: MikroORM

    beforeEach(async () => {
      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )

      orm = await MikroORM.init(
        defineConfig({
          entities: [
            Entity1,
            Entity2,
            RecursiveEntity1,
            RecursiveEntity2,
            DeepRecursiveEntity1,
            DeepRecursiveEntity2,
            DeepRecursiveEntity3,
            DeepRecursiveEntity4,
            InternalCircularDependencyEntity1,
          ],
          clientUrl: getDatabaseURL(dbName),
        })
      )

      const generator = orm.getSchemaGenerator()
      await generator.ensureDatabase()
      await generator.createSchema()
    })

    afterEach(async () => {
      if (orm) {
        const generator = orm.getSchemaGenerator()
        await generator.dropSchema()
        await orm.close(true)
      }

      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )
    })

    it("should successfully mark the entities deleted_at recursively", async () => {
      const manager = orm.em.fork() as SqlEntityManager
      const entity1 = new Entity1({ id: "1", deleted_at: null })
      const entity2 = new Entity2({
        id: "2",
        deleted_at: null,
        entity1: entity1,
      })
      entity1.entity2.add(entity2)
      manager.persist(entity1)
      manager.persist(entity2)

      const deletedAt = new Date()
      await mikroOrmUpdateDeletedAtRecursively(manager, [entity1], deletedAt)

      expect(!!entity1.deleted_at).toEqual(true)
      expect(!!entity2.deleted_at).toEqual(true)
    })

    it("should successfully mark the entities deleted_at recursively with internal parent/child relation", async () => {
      const manager = orm.em.fork() as SqlEntityManager
      const entity1 = new InternalCircularDependencyEntity1({
        id: "1",
        deleted_at: null,
      })

      const childEntity1 = new InternalCircularDependencyEntity1({
        id: "2",
        deleted_at: null,
        parent: entity1,
      })

      manager.persist(entity1)
      manager.persist(childEntity1)

      const deletedAt = new Date()
      await mikroOrmUpdateDeletedAtRecursively(manager, [entity1], deletedAt)

      expect(!!entity1.deleted_at).toEqual(true)
      expect(!!childEntity1.deleted_at).toEqual(true)
    })

    it("should throw an error when a circular dependency is detected", async () => {
      const manager = orm.em.fork() as SqlEntityManager
      const entity1 = new RecursiveEntity1({ id: "1", deleted_at: null })
      const entity2 = new RecursiveEntity2({
        id: "2",
        deleted_at: null,
        entity1: entity1,
      })

      await expect(
        mikroOrmUpdateDeletedAtRecursively(manager, [entity2], new Date())
      ).rejects.toThrow(
        "Unable to soft delete the entity1. Circular dependency detected: RecursiveEntity2 -> entity1 -> RecursiveEntity1 -> entity2 -> RecursiveEntity2"
      )
    })

    it("should throw an error when a circular dependency is detected even at a deeper level", async () => {
      const manager = orm.em.fork() as SqlEntityManager
      const entity1 = new DeepRecursiveEntity1({ id: "1", deleted_at: null })
      const entity3 = new DeepRecursiveEntity3({
        id: "3",
        deleted_at: null,
        entity1: entity1,
      })
      const entity2 = new DeepRecursiveEntity2({
        id: "2",
        deleted_at: null,
        entity1: entity1,
        entity3: entity3,
      })
      const entity4 = new DeepRecursiveEntity4({
        id: "4",
        deleted_at: null,
        entity1: entity1,
      })

      await expect(
        mikroOrmUpdateDeletedAtRecursively(manager, [entity1], new Date())
      ).rejects.toThrow(
        "Unable to soft delete the entity2. Circular dependency detected: DeepRecursiveEntity1 -> entity2 -> DeepRecursiveEntity2 -> entity3 -> DeepRecursiveEntity3 -> entity1 -> DeepRecursiveEntity1"
      )

      await expect(
        mikroOrmUpdateDeletedAtRecursively(manager, [entity2], new Date())
      ).rejects.toThrow(
        "Unable to soft delete the entity3. Circular dependency detected: DeepRecursiveEntity2 -> entity3 -> DeepRecursiveEntity3 -> entity1 -> DeepRecursiveEntity1 -> entity2 -> DeepRecursiveEntity2"
      )

      await mikroOrmUpdateDeletedAtRecursively(manager, [entity4], new Date())
      expect(entity4.deleted_at).not.toBeNull()
      expect(entity1.deleted_at).toBeNull()
      expect(entity2.deleted_at).toBeNull()
      expect(entity3.deleted_at).toBeNull()
    })
  })

  describe("using persisted entities", () => {
    let orm!: MikroORM
    let sqlCapture: SqlCapture

    beforeEach(async () => {
      sqlCapture = createSqlCapture()

      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )

      orm = await MikroORM.init(
        defineConfig({
          entities: [
            CascadeParentEntity,
            CascadeChildEntity,
            CascadeGrandChildEntity,
          ],
          clientUrl: getDatabaseURL(dbName),
          onQuery: sqlCapture.onQuery,
        })
      )

      const generator = orm.getSchemaGenerator()
      await generator.ensureDatabase()
      await generator.createSchema()
    })

    afterEach(async () => {
      if (orm) {
        const generator = orm.getSchemaGenerator()
        await generator.dropSchema()
        await orm.close(true)
      }

      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )
    })

    it("should load the cascading relations of a level together instead of per entity", async () => {
      const seedManager = orm.em.fork() as SqlEntityManager
      for (const parentId of ["1", "2", "3"]) {
        const parent = new CascadeParentEntity({
          id: parentId,
          deleted_at: null,
        })
        seedManager.persist(parent)

        for (const childSuffix of ["a", "b"]) {
          const child = new CascadeChildEntity({
            id: `${parentId}${childSuffix}`,
            deleted_at: null,
            parent,
          })
          seedManager.persist(child)

          for (const grandChildSuffix of ["x", "y"]) {
            seedManager.persist(
              new CascadeGrandChildEntity({
                id: `${child.id}${grandChildSuffix}`,
                deleted_at: null,
                parent: child,
              })
            )
          }
        }
      }
      await seedManager.flush()

      const manager = orm.em.fork() as SqlEntityManager
      const parents = await manager.find(CascadeParentEntity, {})

      sqlCapture.clear()
      const softDeletedEntitiesMap = await mikroOrmUpdateDeletedAtRecursively(
        manager,
        parents,
        new Date()
      )

      // One lookup for the parents' children and one for the children's
      // children, rather than one per parent (3) plus one per child (6)
      const selects = sqlCapture.queries.filter(({ sql }) =>
        sql.trim().toLowerCase().startsWith("select")
      )
      expect(selects).toHaveLength(2)

      expect(
        Object.fromEntries(
          [...softDeletedEntitiesMap].map(([type, entities]) => [
            type,
            entities.map((entity) => entity.id).sort(),
          ])
        )
      ).toEqual({
        CascadeParentEntity: ["1", "2", "3"],
        CascadeChildEntity: ["1a", "1b", "2a", "2b", "3a", "3b"],
        CascadeGrandChildEntity: [
          "1ax",
          "1ay",
          "1bx",
          "1by",
          "2ax",
          "2ay",
          "2bx",
          "2by",
          "3ax",
          "3ay",
          "3bx",
          "3by",
        ],
      })

      await manager.flush()

      const [{ count }] = await manager.getConnection().execute(
        `select (
          (select count(*) from cascade_parent_entity where deleted_at is null) +
          (select count(*) from cascade_child_entity where deleted_at is null) +
          (select count(*) from cascade_grand_child_entity where deleted_at is null)
        ) as count`
      )
      expect(Number(count)).toEqual(0)
    })
  })

  describe("with several to-many relations", () => {
    const capture = createSqlCapture()
    let orm!: MikroORM

    beforeEach(async () => {
      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )

      orm = await MikroORM.init(
        defineConfig({
          entities: [
            MultipleRelationsParent,
            MultipleRelationsChild1,
            MultipleRelationsChild2,
          ],
          clientUrl: getDatabaseURL(dbName),
          onQuery: capture.onQuery,
        })
      )

      const generator = orm.getSchemaGenerator()
      await generator.ensureDatabase()
      await generator.createSchema()
    })

    afterEach(async () => {
      await orm?.close(true)

      await dropDatabase(
        { databaseName: dbName, errorIfNonExist: false },
        pgGodCredentials
      )
    })

    const createParent = async (deletedChildAt: Date | null) => {
      const manager = orm.em.fork() as SqlEntityManager
      manager.create(MultipleRelationsParent, {
        id: "parent",
        deleted_at: null,
      })
      for (const [index, deleted_at] of [
        null,
        null,
        deletedChildAt,
      ].entries()) {
        const data = { id: `child-${index}`, deleted_at, parent: "parent" }
        manager.create(MultipleRelationsChild1, data)
        manager.create(MultipleRelationsChild2, data)
      }
      await manager.flush()
    }

    const updateDeletedAt = async (value: Date | null) => {
      const manager = orm.em.fork() as SqlEntityManager
      const parent = await manager.findOneOrFail(MultipleRelationsParent, {
        id: "parent",
      })
      capture.clear()
      const updated = await mikroOrmUpdateDeletedAtRecursively(
        manager,
        [parent],
        value
      )
      const queries = capture.queries.map(({ sql }) => sql)
      await manager.flush()

      return { updated, queries }
    }

    it("should load each relation in its own query", async () => {
      await createParent(null)

      const { updated, queries } = await updateDeletedAt(new Date())

      expect(updated.get("MultipleRelationsChild1")).toHaveLength(3)
      expect(updated.get("MultipleRelationsChild2")).toHaveLength(3)
      expect(queries.length).toBeGreaterThan(0)
      expect(queries.filter((sql) => sql.split(" join ").length > 2)).toEqual(
        []
      )
    })

    it("should keep the deletion date of relations that are already deleted", async () => {
      const deletedChildAt = new Date("2026-01-01")
      await createParent(deletedChildAt)

      const { updated } = await updateDeletedAt(new Date())

      expect(updated.get("MultipleRelationsChild1")).toHaveLength(2)
      const child = await orm.em
        .fork()
        .findOneOrFail(MultipleRelationsChild1, { id: "child-2" })
      expect(new Date(child.deleted_at!)).toEqual(deletedChildAt)
    })

    it("should delete and restore relations that were only partly loaded", async () => {
      await createParent(null)

      for (const value of [new Date(), null]) {
        const manager = orm.em.fork() as SqlEntityManager
        const parent = await manager.findOneOrFail(
          MultipleRelationsParent,
          { id: "parent" },
          {
            populate: ["children1"],
            populateWhere: { children1: { id: "child-0" } },
          }
        )
        expect(parent.children1).toHaveLength(1)

        await mikroOrmUpdateDeletedAtRecursively(manager, [parent], value)
        await manager.flush()

        expect(
          await orm.em.fork().count(MultipleRelationsChild1, {
            deleted_at: value ? { $ne: null } : null,
          })
        ).toBe(3)
      }
    })

    it("should cascade from entities loaded by another manager", async () => {
      await createParent(null)
      const parent = await orm.em
        .fork()
        .findOneOrFail(MultipleRelationsParent, { id: "parent" })

      const manager = orm.em.fork() as SqlEntityManager
      await mikroOrmUpdateDeletedAtRecursively(manager, [parent], new Date())
      await manager.flush()

      const verifyManager = orm.em.fork()
      expect(
        await verifyManager.count(MultipleRelationsChild1, { deleted_at: null })
      ).toBe(0)
      expect(
        await verifyManager.count(MultipleRelationsChild2, { deleted_at: null })
      ).toBe(0)
    })

    it("should restore the deleted relations", async () => {
      await createParent(null)
      await updateDeletedAt(new Date())

      const { updated } = await updateDeletedAt(null)

      expect(updated.get("MultipleRelationsChild1")).toHaveLength(3)
      const manager = orm.em.fork()
      expect(
        await manager.count(MultipleRelationsChild1, { deleted_at: null })
      ).toBe(3)
      expect(
        await manager.count(MultipleRelationsChild2, { deleted_at: null })
      ).toBe(3)
    })
  })
})
