import { retryDelayMs } from ".."
import { backoffSql, claimSql } from "../postgres"

describe("claimSql", () => {
  it("claims due rows with a lease, skipping locked ones", () => {
    expect(
      claimSql({
        table: "queue_message",
        alias: "m",
        owner: "$1",
        claimMs: "$2",
        ownerColumn: "claimed_by",
        leaseColumn: "available_at",
        where: `m.available_at <= now()
           AND m.status = 'ready'`,
        orderBy: "m.available_at",
        limit: "$3",
        returning: "m.id",
      })
    ).toBe(`WITH claim_picked AS MATERIALIZED (
         SELECT m.id FROM queue_message m
         WHERE m.available_at <= now()
           AND m.status = 'ready'
         ORDER BY m.available_at
         LIMIT $3
         FOR UPDATE OF m SKIP LOCKED
       )
       UPDATE queue_message m
       SET claimed_by = $1,
           available_at = now() + ($2::bigint * interval '1 millisecond')
       WHERE m.id IN (SELECT id FROM claim_picked)
       RETURNING m.id`)
  })

  it("selects by another key without an alias", () => {
    const sql = claimSql({
      table: "schedule",
      key: "name",
      owner: "$1",
      claimMs: "$2",
      ownerColumn: "owner",
      leaseColumn: "until",
      alsoSet: ["updated_at = now()"],
      where: "true",
      orderBy: "name",
      limit: "1",
      returning: "*",
    })
    expect(sql).toContain("SELECT name FROM schedule\n")
    expect(sql).toContain("WHERE name IN (SELECT name FROM claim_picked)")
    expect(sql).toContain("updated_at = now()")
    expect(sql).toContain("FOR UPDATE SKIP LOCKED")
  })

  it("rejects identifiers that are not plain names", () => {
    const claim = {
      table: "app.queue",
      owner: "$1",
      claimMs: "$2",
      ownerColumn: "owner",
      leaseColumn: "until",
      where: "true",
      orderBy: "id",
      limit: "1",
      returning: "id",
    }
    expect(claimSql(claim)).toContain("UPDATE app.queue")
    expect(() => claimSql({ ...claim, table: "queue; DROP TABLE x" })).toThrow(
      'invalid table "queue; DROP TABLE x"'
    )
    expect(() => claimSql({ ...claim, key: "id) OR (true" })).toThrow(
      "invalid key"
    )
    expect(() => claimSql({ ...claim, alias: "a.b" })).toThrow("invalid alias")
    expect(() => claimSql({ ...claim, ownerColumn: "x = 1, y" })).toThrow(
      "invalid ownerColumn"
    )
  })
})

describe("backoff", () => {
  it("doubles the base delay per failed attempt, up to the maximum", () => {
    const policy = { baseDelayMs: 100, maxDelayMs: 1_000 }
    expect([0, 1, 2, 3, 4, 100].map((n) => retryDelayMs(policy, n))).toEqual([
      100, 200, 400, 800, 1_000, 1_000,
    ])
    expect(backoffSql({ attempts: "a", baseMs: "$1", maxMs: "$2" })).toContain(
      "$1::double precision * power(2, LEAST(a, 40))"
    )
  })
})
