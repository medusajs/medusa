import { isSharedConnectionSymbol } from "@medusajs/framework/utils"
import loader from "../index"

const run = async (options: Record<string | symbol, unknown>) => {
  const registered: Record<string, unknown> = {}
  const moduleKnex = { name: "module" }
  const appKnex = { name: "app" }
  const services: Record<string, unknown> = {
    configModule: { projectConfig: { databaseUrl: "postgres://app/db" } },
    manager: { getKnex: () => moduleKnex },
    __pg_connection__: appKnex,
  }
  const container = {
    resolve: (key: string) => services[key],
    register: (values: Record<string, { resolve(): unknown }>) => {
      for (const [key, value] of Object.entries(values)) {
        registered[key] = value.resolve()
      }
    },
  }
  await loader({ container, options } as never)
  return { registered, moduleKnex, appKnex }
}

describe("event bus loader", () => {
  it("claims through a given connection, not a database the environment names", async () => {
    process.env.EVENT_BUS_DATABASE_URL = "postgres://elsewhere/db"
    try {
      const { registered, moduleKnex } = await run({
        database: { connection: {} },
      })

      expect(registered).toEqual(
        expect.objectContaining({
          eventBusPostgresConnection: moduleKnex,
          eventBusPostgresDatabase: undefined,
          eventBusPostgresOwnDatabase: true,
        })
      )
    } finally {
      delete process.env.EVENT_BUS_DATABASE_URL
    }
  })

  it("opens the dispatcher pool on the module's own database URL", async () => {
    const { registered, moduleKnex } = await run({
      database: { clientUrl: "postgres://localhost/events" },
    })

    expect(registered).toEqual(
      expect.objectContaining({
        eventBusPostgresConnection: moduleKnex,
        eventBusPostgresDatabase: expect.objectContaining({
          clientUrl: "postgres://localhost/events",
        }),
        eventBusPostgresOwnDatabase: true,
      })
    )
  })

  it("uses the application's connection by default", async () => {
    const { registered, appKnex } = await run({
      database: { clientUrl: "postgres://app/db" },
      [isSharedConnectionSymbol]: true,
    })

    expect(registered).toEqual(
      expect.objectContaining({
        eventBusPostgresConnection: appKnex,
        eventBusPostgresDatabase: undefined,
        eventBusPostgresOwnDatabase: false,
      })
    )
  })
})
