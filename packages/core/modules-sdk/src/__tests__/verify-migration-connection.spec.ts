import { MedusaError } from "@medusajs/utils"
import { EventEmitter } from "events"
import { verifyMigrationConnection } from "../medusa-app"

describe("verifyMigrationConnection", () => {
  afterEach(() => {
    delete process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT
  })

  it("resolves when the database responds", async () => {
    const knex = {
      raw: jest.fn().mockResolvedValue([{ "?column?": 1 }]),
    }

    await expect(
      verifyMigrationConnection(knex as any)
    ).resolves.toBeUndefined()
    expect(knex.raw).toHaveBeenCalledWith("SELECT 1")
  })

  it("throws an actionable error with a troubleshooting link when the connection hangs", async () => {
    process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT = "50"

    const knex = {
      // Simulates a stalled connection that never resolves.
      raw: jest.fn().mockReturnValue(new Promise(() => {})),
    }

    const error = await verifyMigrationConnection(knex as any).catch((e) => e)

    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toEqual(MedusaError.Types.DB_ERROR)
    expect(error.message).toContain("timed out")
    expect(error.message).toContain(
      "https://docs.medusajs.com/resources/troubleshooting/database-errors"
    )
  })

  it("wraps a connection error with a troubleshooting link", async () => {
    const knex = {
      raw: jest
        .fn()
        .mockRejectedValue(new Error("connect ECONNREFUSED 127.0.0.1:5432")),
    }

    const error = await verifyMigrationConnection(knex as any).catch((e) => e)

    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toEqual(MedusaError.Types.DB_ERROR)
    expect(error.message).toContain("ECONNREFUSED")
    expect(error.message).toContain(
      "https://docs.medusajs.com/resources/troubleshooting/database-errors"
    )
  })

  describe("when the pool hides the connection error", () => {
    const createPendingKnex = (message: string) => {
      const pool = new EventEmitter()

      return {
        client: { pool },
        raw: jest.fn().mockImplementation(() => {
          setImmediate(() => pool.emit("createFail", 1, new Error(message)))
          return new Promise(() => {})
        }),
      }
    }

    it("fails without waiting for the timeout when the server doesn't support SSL", async () => {
      process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT = "1000"
      const knex = createPendingKnex(
        "The server does not support SSL connections"
      )

      const error = await verifyMigrationConnection(knex as any).catch((e) => e)

      expect(error).toBeInstanceOf(MedusaError)
      expect(error.type).toEqual(MedusaError.Types.DB_ERROR)
      expect(error.message).toContain(
        "The server does not support SSL connections"
      )
      expect(error.message).toContain("sslmode=disable")
      expect(error.message).not.toContain("timed out")
      expect(knex.client.pool.listenerCount("createFail")).toEqual(0)
    })

    it("keeps waiting on other errors and includes the last one in the timeout error", async () => {
      process.env.MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT = "50"
      const knex = createPendingKnex("connect ECONNREFUSED 10.0.0.1:5432")

      const error = await verifyMigrationConnection(knex as any).catch((e) => e)

      expect(error).toBeInstanceOf(MedusaError)
      expect(error.message).toContain("timed out")
      expect(error.message).toContain("connect ECONNREFUSED 10.0.0.1:5432")
      expect(error.message).not.toContain("sslmode=disable")
      expect(knex.client.pool.listenerCount("createFail")).toEqual(0)
    })
  })
})
