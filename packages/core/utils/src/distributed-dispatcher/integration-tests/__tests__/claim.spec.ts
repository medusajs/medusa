import { createDatabase, dropDatabase } from "pg-god"
import { createClient } from "../../../pg"
import { claimSql } from "../../postgres"

jest.setTimeout(30000)

const DB_HOST = process.env.DB_HOST ?? "localhost"
const DB_USERNAME = process.env.DB_USERNAME ?? ""
const DB_PASSWORD = process.env.DB_PASSWORD ?? ""
const databaseName = "medusa-utils-claim-integration"

const pgGodCredentials = {
  user: DB_USERNAME,
  password: DB_PASSWORD,
  host: DB_HOST,
}

const connect = async () => {
  const client = createClient({ ...pgGodCredentials, database: databaseName })
  await client.connect()
  return client
}

describe("claimSql against Postgres", () => {
  let client: Awaited<ReturnType<typeof connect>>

  beforeAll(async () => {
    await dropDatabase(
      { databaseName, errorIfNonExist: false },
      pgGodCredentials
    )
    await createDatabase({ databaseName }, pgGodCredentials)
    client = await connect()
  })

  afterAll(async () => {
    await client?.end()
    await dropDatabase(
      { databaseName, errorIfNonExist: false },
      pgGodCredentials
    )
  })

  beforeEach(async () => {
    await client.query(`DROP TABLE IF EXISTS queue_message`)
    await client.query(`CREATE TABLE queue_message (
      id text PRIMARY KEY,
      status text NOT NULL,
      claimed_by text,
      available_at timestamptz NOT NULL DEFAULT now() - interval '1 second',
      attempts integer NOT NULL DEFAULT 0
    )`)
    await client.query(`INSERT INTO queue_message (id, status)
      VALUES ('a', 'ready'), ('b', 'ready'), ('c', 'ready'), ('d', 'done')`)
  })

  it("claims under an alias that the assignments and the returned columns use", async () => {
    const { rows } = await client.query(
      claimSql({
        table: "queue_message",
        alias: "m",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "available_at",
        alsoSet: ["attempts = m.attempts + 1"],
        where: `m.available_at <= now() AND m.status = 'ready'`,
        orderBy: "m.id",
        limit: "$3",
        returning: "m.id, m.attempts",
      }),
      ["worker-1", 30000, 2]
    )

    expect(rows).toEqual(
      expect.arrayContaining([
        { id: "a", attempts: 1 },
        { id: "b", attempts: 1 },
      ])
    )
    expect(rows).toHaveLength(2)
    const { rows: claimed } = await client.query(
      `SELECT id FROM queue_message WHERE claimed_by = 'worker-1' ORDER BY id`
    )
    expect(claimed.map((r) => r.id)).toEqual(["a", "b"])
  })

  it("claims without an alias", async () => {
    const { rows } = await client.query(
      claimSql({
        table: "queue_message",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "available_at",
        alsoSet: ["attempts = attempts + 1"],
        where: `available_at <= now() AND status = 'ready'`,
        orderBy: "id",
        limit: "$3",
        returning: "id, attempts",
      }),
      ["worker-1", 30000, 10]
    )

    expect(rows.map((r) => r.id).sort()).toEqual(["a", "b", "c"])
    expect(rows.every((r) => r.attempts === 1)).toBe(true)
  })

  it("skips the rows another transaction holds", async () => {
    const other = await connect()
    try {
      await other.query("BEGIN")
      await other.query(
        `SELECT id FROM queue_message WHERE id = 'a' FOR UPDATE`
      )

      const { rows } = await client.query(
        claimSql({
          table: "queue_message",
          alias: "m",
          owner: "$1",
          claimMs: "$2",
          ownerColumn: "claimed_by",
          leaseColumn: "available_at",
          where: `m.available_at <= now() AND m.status = 'ready'`,
          orderBy: "m.id",
          limit: "$3",
          returning: "m.id",
        }),
        ["worker-2", 30000, 10]
      )

      expect(rows.map((r) => r.id).sort()).toEqual(["b", "c"])
    } finally {
      await other.query("ROLLBACK")
      await other.end()
    }
  })
})
