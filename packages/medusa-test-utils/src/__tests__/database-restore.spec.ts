import { ModulesSdkUtils } from "@medusajs/framework/utils"
import net from "net"
import { dbTestUtilFactory } from "../database"
import {
  closeWaitingroomClient,
  createDatabase,
  createPostgresDatabaseTemplate,
  dropDatabase,
  dropPostgresDatabaseTemplate,
} from "../medusa-test-runner-utils/postgres-template"

jest.setTimeout(30 * 1000)

const SOCKET_CLOSE_DELAY_MS = 2000

function startDelayedCloseProxy(): Promise<net.Server> {
  const server = net.createServer((client) => {
    const upstream = net.connect({
      host: process.env.DB_HOST ?? "localhost",
      port: parseInt(process.env.DB_PORT ?? "5432"),
    })

    client.on("data", (data) => upstream.write(data))
    upstream.on("data", (data) => client.write(data))
    upstream.on("close", () =>
      setTimeout(() => client.destroy(), SOCKET_CLOSE_DELAY_MS).unref()
    )
    client.on("close", () => upstream.destroy())
    client.on("error", () => upstream.destroy())
    upstream.on("error", () => void 0)
  })

  return new Promise((resolve) => server.listen(0, () => resolve(server)))
}

describe("dbTestUtilFactory restore", () => {
  const databaseName = `medusa-test-utils-restore-${process.env.JEST_WORKER_ID ?? 1}`
  const templateName = `${databaseName}-template`

  let proxy: net.Server
  let pgConnection: any

  beforeAll(async () => {
    await dropDatabase({ databaseName })
    await createDatabase({ databaseName })
    await createPostgresDatabaseTemplate({ databaseName, templateName })
    proxy = await startDelayedCloseProxy()

    const { port } = proxy.address() as net.AddressInfo
    const user = encodeURIComponent(process.env.DB_USERNAME ?? "postgres")
    const password = process.env.DB_PASSWORD
      ? `:${encodeURIComponent(process.env.DB_PASSWORD)}`
      : ""

    pgConnection = ModulesSdkUtils.createPgConnection({
      clientUrl: `postgres://${user}${password}@localhost:${port}/${databaseName}`,
      schema: "public",
      pool: { min: 2, max: 10 },
    })
  })

  afterAll(async () => {
    await pgConnection?.destroy()
    await new Promise((resolve) => proxy?.close(resolve))
    await dropPostgresDatabaseTemplate(templateName)
    await dropDatabase({ databaseName })
    await closeWaitingroomClient()
  })

  it("should not hand a connection killed by the restore to the next query", async () => {
    const dbUtils = dbTestUtilFactory()
    dbUtils.pgConnection_ = pgConnection

    let restored = false
    const backgroundWork = Array.from({ length: 4 }, async () => {
      while (!restored) {
        const error = await pgConnection
          .raw("SELECT pg_sleep(0.01)")
          .then(() => null)
          .catch((error: { code?: string }) => error)

        if (error?.code === "57P01") {
          return
        }
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 200))

    await dbUtils.restore({ databaseName, templateName })
    restored = true
    await Promise.all(backgroundWork)

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => pgConnection.raw("SELECT 1 AS value"))
    )

    expect(
      results.map((result) =>
        result.status === "fulfilled"
          ? result.value.rows[0].value
          : result.reason.message
      )
    ).toEqual([1, 1, 1, 1])
  })
})
