import { fromKnex, SqlClient, statementName } from "../store/postgres/client"
import { PostgresStore } from "../store/postgres/postgres-store"

function client(rows: Record<string, unknown>[] = []) {
  const queries: string[] = []
  const sql: SqlClient = {
    query: async (text: string) => {
      queries.push(text)
      return { rows: rows as any[], rowCount: rows.length }
    },
  }
  return { sql, queries }
}

const busy: SqlClient = {
  query: () => new Promise(() => undefined),
}

describe("PostgresStore clients", () => {
  it("renews leases on the heartbeat client while the main one is busy", async () => {
    const heartbeats = client([{ reaper: "worker" }])
    const store = new PostgresStore({
      client: busy,
      heartbeatClient: heartbeats.sql,
    })

    await expect(
      store.heartbeat(
        { id: "worker", mode: "shared" },
        { liveMs: 1000, renewRunIds: ["run"] }
      )
    ).resolves.toEqual({ reaper: "worker" })
    expect(heartbeats.queries).toHaveLength(1)
  })

  it("lists runs on the query client", async () => {
    const queries = client([{ total: 0 }])
    const store = new PostgresStore({ client: busy, queryClient: queries.sql })

    await store.queryRuns({}, { limit: 10, offset: 0 })

    expect(queries.queries.length).toBeGreaterThan(0)
  })
})

describe("fromKnex", () => {
  function fakeKnex() {
    const raw: { sql: string; bindings: unknown[] }[] = []
    const prepared: { name: string; text: string; values: unknown[] }[] = []
    let held = 0
    const connection = {
      query: async (config: {
        name: string
        text: string
        values: unknown[]
      }) => {
        prepared.push(config)
        if (config.text.includes("fail")) {
          throw new Error("failed")
        }
        return { rows: [{ ok: true }], rowCount: 1 }
      },
    }
    const knex = {
      raw: async (sql: string, bindings: unknown[] = []) => {
        raw.push({ sql, bindings })
        return { rows: [{ ok: true }], rowCount: 1 }
      },
      client: {
        acquireConnection: async () => {
          held++
          return connection
        },
        releaseConnection: async () => {
          held--
        },
      },
    }
    return { knex, raw, prepared, held: () => held }
  }

  it("sends statements through knex.raw with ? bindings by default", async () => {
    const fake = fakeKnex()
    const sql = fromKnex(fake.knex)

    await sql.query("SELECT $1, $2, $1", ["a", "b"])

    expect(fake.raw).toEqual([
      { sql: "SELECT ?, ?, ?", bindings: ["a", "b", "a"] },
    ])
    expect(fake.prepared).toEqual([])
  })

  it("sends named prepared statements on a pool connection when asked", async () => {
    const fake = fakeKnex()
    const sql = fromKnex(fake.knex, { preparedStatements: true })

    const result = await sql.query("SELECT $1", ["a"])
    await sql.query("SELECT $1", ["b"])
    await sql.query("SELECT $1 + 1", ["c"])

    expect(result).toEqual({ rows: [{ ok: true }], rowCount: 1 })
    expect(fake.raw).toEqual([])
    expect(fake.prepared.map((q) => q.text)).toEqual([
      "SELECT $1",
      "SELECT $1",
      "SELECT $1 + 1",
    ])
    expect(fake.prepared[0].name).toBe(statementName("SELECT $1"))
    expect(fake.prepared[1].name).toBe(fake.prepared[0].name)
    expect(fake.prepared[2].name).not.toBe(fake.prepared[0].name)
    expect(fake.prepared[1].values).toEqual(["b"])
    expect(fake.held()).toBe(0)
  })

  it("returns the connection when a prepared statement fails", async () => {
    const fake = fakeKnex()
    const sql = fromKnex(fake.knex, { preparedStatements: true })

    await expect(sql.query("SELECT fail")).rejects.toThrow("failed")
    expect(fake.held()).toBe(0)
  })
})
