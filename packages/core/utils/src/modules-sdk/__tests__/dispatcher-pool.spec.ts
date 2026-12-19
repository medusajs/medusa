import {
  acquireDispatcherPool,
  createDispatcherPool,
  databaseChannel,
} from "../dispatcher-pool"
import { createPgConnection } from "../create-pg-connection"

const URL = "postgres://user:secret@localhost:5432/app"
const config = (databaseUrl: string, databaseSchema?: string) => ({
  projectConfig: { databaseUrl, databaseSchema },
})

describe("createDispatcherPool", () => {
  it("opens an idle pool from the project database URL", async () => {
    const knex = createDispatcherPool(
      config(`${URL}?ssl_mode=disable`),
      undefined
    )
    try {
      expect(knex!.client.config.connection.connectionString).toBe(URL)
      expect(knex!.client.pool.min).toBe(0)
      expect(knex!.client.pool.max).toBe(2)
      expect(knex!.client.pool.acquireTimeoutMillis).toBe(7_000)
    } finally {
      await knex?.destroy()
    }
  })

  it("copies a connection createPgConnection opened", async () => {
    const shared = createPgConnection({ clientUrl: URL, schema: "store" })
    const knex = createDispatcherPool(undefined, shared, { max: 4 })
    try {
      expect(knex).not.toBe(shared)
      expect(knex!.client.config.connection.connectionString).toBe(URL)
      expect(knex!.client.config.searchPath).toBe("store")
      expect(knex!.client.pool.max).toBe(4)
    } finally {
      await knex?.destroy()
      await shared.destroy()
    }
  })

  it("opens nothing for a connection it cannot copy", () => {
    expect(createDispatcherPool(undefined, { raw: () => {} })).toBeUndefined()
  })
})

describe("databaseChannel", () => {
  it("names the database without credentials", () => {
    const channel = databaseChannel("app", config(URL), undefined)
    expect(channel).toMatch(/^app:[0-9a-f]{12}$/)
    expect(channel).toBe(
      databaseChannel(
        "app",
        config("postgres://other@localhost:5432/app"),
        undefined
      )
    )
    expect(channel).not.toBe(
      databaseChannel("app", config(URL, "tenant"), undefined)
    )
  })

  it("names nothing without a database URL", () => {
    expect(databaseChannel("app", undefined, { raw: () => {} })).toBeUndefined()
  })
})

describe("acquireDispatcherPool", () => {
  it("shares one pool per database, sized by the first caller", async () => {
    const warn = jest.fn()
    const first = acquireDispatcherPool(config(URL), undefined, { max: 5 })
    const smaller = acquireDispatcherPool(
      config("postgres://other@localhost:5432/app"),
      undefined,
      { max: 2, logger: { warn } }
    )
    const larger = acquireDispatcherPool(config(URL), undefined, {
      max: 8,
      logger: { warn },
    })
    const other = acquireDispatcherPool(
      config("postgres://localhost:5432/events"),
      undefined
    )

    expect(smaller.value).toBe(first.value)
    expect(larger.value).toBe(first.value)
    expect(other.value).not.toBe(first.value)
    expect(first.value!.client.pool.max).toBe(5)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("5 connections")

    const knex = first.value!
    await first.release()
    await smaller.release()
    expect(knex.client.pool).toBeDefined()
    await larger.release()
    // knex drops its pool when destroyed.
    expect(knex.client.pool).toBeUndefined()
    await other.release()
  })

  it("has no pool for a connection it cannot copy", async () => {
    const handle = acquireDispatcherPool(undefined, { raw: () => {} })
    expect(handle.value).toBeUndefined()
    await handle.release()
  })
})
