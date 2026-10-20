import { ModulesSdkUtils } from "@medusajs/framework/utils"
import {
  createEngineKnex,
  enginePoolSize,
  notifierChannel,
} from "../engine-pool"

const URL = "postgres://user:pass@localhost:5432/medusa"

async function destroy(knex: { destroy: () => Promise<void> } | undefined) {
  await knex?.destroy()
}

describe("createEngineKnex", () => {
  it("opens a pool of at most two connections from the application database URL", async () => {
    const password = () => "token"
    const knex = createEngineKnex(
      {
        projectConfig: {
          databaseUrl: `${URL}?ssl_mode=disable`,
          databaseSchema: "store",
          databaseDriverOptions: {
            pool: { min: 5, max: 50 },
            dynamicPassword: password,
            connection: { ssl: { rejectUnauthorized: false } },
          },
        },
      } as never,
      undefined
    )

    try {
      expect(knex!.client.config.connection.connectionString).toBe(URL)
      expect(knex!.client.config.searchPath).toBe("store")
      expect(knex!.client.config.connection.password).toBe(password)
      expect(knex!.client.config.connection.ssl).toEqual({
        rejectUnauthorized: false,
      })
      expect(knex!.client.pool.min).toBe(0)
      expect(knex!.client.pool.max).toBe(2)
      // Two seconds of waiting plus the default five second connect timeout.
      expect(knex!.client.pool.acquireTimeoutMillis).toBe(7_000)
      expect(knex!.client.pool.idleTimeoutMillis).toBe(30_000)
    } finally {
      await destroy(knex)
    }
  })

  it("prefers the application URL over the shared connection", async () => {
    const shared = ModulesSdkUtils.createPgConnection({
      clientUrl: "postgres://shared@localhost:5432/other",
      schema: "public",
    })
    const knex = createEngineKnex(
      { projectConfig: { databaseUrl: URL } } as never,
      shared
    )

    try {
      expect(knex).not.toBe(shared)
      expect(knex!.client.config.connection.connectionString).toBe(URL)
      expect(knex!.client.pool.max).toBe(2)
    } finally {
      await destroy(knex)
      await destroy(shared)
    }
  })

  it("copies the shared connection when the application has no database URL", async () => {
    const shared = ModulesSdkUtils.createPgConnection({
      clientUrl: `${URL}?ssl_mode=require`,
      schema: "store",
      driverOptions: {
        dynamicPassword: () => "token",
      },
    })
    const knex = createEngineKnex(undefined, shared)

    try {
      expect(knex).not.toBe(shared)
      expect(knex!.client.config.connection.connectionString).toBe(URL)
      expect(knex!.client.config.searchPath).toBe("store")
      expect(typeof knex!.client.config.connection.password).toBe("function")
      expect(knex!.client.pool.min).toBe(0)
      expect(knex!.client.pool.max).toBe(2)
    } finally {
      await destroy(knex)
      await destroy(shared)
    }
  })

  it("opens a pool of the given size", async () => {
    const knex = createEngineKnex(
      { projectConfig: { databaseUrl: URL } } as never,
      undefined,
      { max: 1 }
    )
    try {
      expect(knex!.client.pool.max).toBe(1)
    } finally {
      await destroy(knex)
    }
  })

  it("gives a connection the configured connect timeout before an acquire times out", async () => {
    const knex = createEngineKnex(
      {
        projectConfig: {
          databaseUrl: URL,
          databaseDriverOptions: {
            connection: { connectionTimeoutMillis: 10_000 },
          },
        },
      } as never,
      undefined
    )
    try {
      expect(knex!.client.config.connection.connectionTimeoutMillis).toBe(
        10_000
      )
      expect(knex!.client.pool.acquireTimeoutMillis).toBe(12_000)
    } finally {
      await destroy(knex)
    }
  })

  it("sizes the checkpoint pool from the runs an instance drives at once", () => {
    expect(enginePoolSize(undefined)).toBe(5)
    expect(enginePoolSize(1)).toBe(2)
    expect(enginePoolSize(50)).toBe(5)
    expect(enginePoolSize(1000)).toBe(10)
  })

  it("leaves a stand-in connection shared when it has no database settings", () => {
    expect(
      createEngineKnex(undefined, { raw: async () => ({}) })
    ).toBeUndefined()
  })
})

describe("notifierChannel", () => {
  const channel = (databaseUrl: string, databaseSchema?: string) =>
    notifierChannel(
      { projectConfig: { databaseUrl, databaseSchema } } as never,
      undefined
    )

  it("is the same for every instance of an application", () => {
    expect(channel("postgres://a:secret@db:5432/shop?ssl_mode=disable")).toBe(
      channel("postgres://b:other@db:5432/shop")
    )
    expect(channel("postgres://a@db:5432/shop")).toMatch(
      /^workflow_engine:[0-9a-f]{12}$/
    )
  })

  it("differs between applications", () => {
    const shop = channel("postgres://db:5432/shop")
    expect(channel("postgres://db:5432/other")).not.toBe(shop)
    expect(channel("postgres://other-db:5432/shop")).not.toBe(shop)
    expect(channel("postgres://db:5432/shop", "tenant")).not.toBe(shop)
  })

  it("does not contain the credentials", () => {
    expect(channel("postgres://user:secret@db:5432/shop")).not.toContain(
      "secret"
    )
  })
})
