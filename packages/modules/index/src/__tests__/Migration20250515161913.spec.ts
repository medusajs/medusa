import { Migration20250515161913 } from "../migrations/Migration20250515161913"

describe("Migration20250515161913", () => {
  it("should only select tables with the literal cat_ prefix", async () => {
    const queries: string[] = []
    const migration = Object.create(Migration20250515161913.prototype)
    migration.addSql = (sql: string) => queries.push(sql)

    await migration.up()

    const sql = queries.join("\n")
    expect(sql).not.toMatch(/LIKE 'cat_%'/)
    expect(sql).toContain("starts_with(tablename, 'cat_')")
  })
})
