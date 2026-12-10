import { TestDatabaseUtils } from "@medusajs/test-utils"
import { AddressInfo, connect, createServer, Server, Socket } from "net"
import { createEngineKnex } from "../../src/loaders/engine-pool"

jest.setTimeout(30_000)

const CONNECT_DELAY_MS = 2_500

/**
 * A proxy to the test database that holds every new connection for a while,
 * like a database that is slow to accept connections.
 */
async function slowToConnectProxy() {
  const database = new URL(TestDatabaseUtils.getDatabaseURL("postgres"))
  const { hostname, port: databasePort } = database
  const sockets = new Set<Socket>()
  const server: Server = createServer((client) => {
    sockets.add(client)
    setTimeout(() => {
      const upstream = connect(Number(databasePort), hostname)
      sockets.add(upstream)
      client.pipe(upstream).pipe(client)
      upstream.on("error", () => client.destroy())
      client.on("error", () => upstream.destroy())
    }, CONNECT_DELAY_MS)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  database.host = `127.0.0.1:${port}`
  return {
    url: database.toString(),
    close: async () => {
      sockets.forEach((socket) => socket.destroy())
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

describe("engine pool", () => {
  it("waits for a connection that is slow to open instead of failing the statement", async () => {
    const proxy = await slowToConnectProxy()
    const knex = createEngineKnex(
      { projectConfig: { databaseUrl: proxy.url } } as never,
      undefined
    )
    try {
      await expect(knex!.raw("select 1 as one")).resolves.toEqual(
        expect.objectContaining({ rows: [{ one: 1 }] })
      )
    } finally {
      await knex?.destroy()
      await proxy.close()
    }
  })
})
