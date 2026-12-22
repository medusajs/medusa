import {
  acquireDispatcherPool,
  createDispatcherPool,
  databaseChannel,
} from "../dispatcher-pool"
import {
  createPgConnection,
  pgConnectionOptionsSymbol,
} from "../create-pg-connection"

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
      expect(Object.isFrozen((shared as any)[pgConnectionOptionsSymbol])).toBe(
        true
      )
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
  it("shares one pool per database and credentials, grown to the largest request", async () => {
    const first = acquireDispatcherPool(config(URL), undefined, { max: 5 })
    const smaller = acquireDispatcherPool(config(URL), undefined, { max: 2 })
    const larger = acquireDispatcherPool(config(URL), undefined, { max: 8 })
    const otherUser = acquireDispatcherPool(
      config("postgres://other@localhost:5432/app"),
      undefined
    )
    const otherDatabase = acquireDispatcherPool(
      config("postgres://localhost:5432/events"),
      undefined
    )

    expect(smaller.value).toBe(first.value)
    expect(larger.value).toBe(first.value)
    expect(otherUser.value).not.toBe(first.value)
    expect(otherDatabase.value).not.toBe(first.value)
    expect(first.value!.client.pool.max).toBe(8)

    const knex = first.value!
    await first.release()
    await smaller.release()
    expect(knex.client.pool).toBeDefined()
    await larger.release()
    // knex drops its pool when destroyed.
    expect(knex.client.pool).toBeUndefined()
    await otherUser.release()
    await otherDatabase.release()
  })

  it("shares a pool only between identical connection settings", async () => {
    const plain = acquireDispatcherPool(config(URL), undefined)
    const withParams = acquireDispatcherPool(
      config(`${URL}?application_name=events`),
      undefined
    )
    const withSsl = acquireDispatcherPool(
      {
        projectConfig: {
          databaseUrl: URL,
          databaseDriverOptions: { ssl: { rejectUnauthorized: false } },
        },
      },
      undefined
    )
    const sameSsl = acquireDispatcherPool(
      {
        projectConfig: {
          databaseUrl: URL,
          databaseDriverOptions: { ssl: { rejectUnauthorized: false } },
        },
      },
      undefined
    )

    expect(withParams.value).not.toBe(plain.value)
    expect(withSsl.value).not.toBe(plain.value)
    expect(sameSsl.value).toBe(withSsl.value)
    await Promise.all(
      [plain, withParams, withSsl, sameSsl].map((handle) => handle.release())
    )
  })

  it("never shares a pool whose driver options hold a function", async () => {
    const dynamic = () => ({
      projectConfig: {
        databaseUrl: URL,
        databaseDriverOptions: { dynamicPassword: async () => "secret" },
      },
    })
    const first = acquireDispatcherPool(dynamic(), undefined)
    const second = acquireDispatcherPool(dynamic(), undefined)

    expect(second.value).not.toBe(first.value)
    const knex = first.value!
    await first.release()
    expect(knex.client.pool).toBeUndefined()
    await second.release()
  })

  it("opens on a database named directly, whatever the config says", async () => {
    const handle = acquireDispatcherPool(config(URL), undefined, {
      database: { clientUrl: "postgres://localhost:5432/events", schema: "ev" },
    })
    const sameDatabase = acquireDispatcherPool(
      config("postgres://localhost:5432/events", "ev"),
      undefined
    )

    expect(handle.value!.client.config.searchPath).toBe("ev")
    expect(sameDatabase.value).toBe(handle.value)
    await handle.release()
    await sameDatabase.release()
  })

  it("has no pool for a connection it cannot copy", async () => {
    const handle = acquireDispatcherPool(undefined, { raw: () => {} })
    expect(handle.value).toBeUndefined()
    await handle.release()
  })
})
