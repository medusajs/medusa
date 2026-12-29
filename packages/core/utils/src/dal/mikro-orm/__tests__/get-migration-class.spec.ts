import { Migration } from "@medusajs/deps/mikro-orm/migrations"
import { getMigrationClass } from "../get-migration-class"

class Migration20260101000000 extends Migration {
  async up(): Promise<void> {}
}

const path = "/app/migrations/Migration20260101000000.js"

describe("getMigrationClass", () => {
  it.each([
    ["a named export", { Migration20260101000000 }],
    [
      "a named export after another export",
      { TABLE: "post", helper: () => {}, Migration20260101000000 },
    ],
    [
      "a named export after another class",
      { Helper: class {}, Migration20260101000000 },
    ],
    ["a default export class", { default: Migration20260101000000 }],
    [
      "a default object wrapping the exports",
      {
        default: { TABLE: "post", Migration20260101000000 },
        TABLE: "post",
      },
    ],
    [
      "a nested default export class",
      { default: { default: Migration20260101000000 } },
    ],
  ])("should pick %s", (_, moduleExports) => {
    expect(getMigrationClass(moduleExports, path)).toBe(Migration20260101000000)
  })

  it("should pick a class of another copy of mikro-orm by its up method", () => {
    class OtherCopyMigration {
      async up(): Promise<void> {}
    }

    expect(
      getMigrationClass({ Helper: class {}, OtherCopyMigration }, path)
    ).toBe(OtherCopyMigration)
  })

  it("should fall back to the first export", () => {
    class Unknown {}

    expect(getMigrationClass({ Unknown, other: "value" }, path)).toBe(Unknown)
  })

  it.each([
    ["nothing is exported", {}],
    ["no export is a class", { TABLE: "post", helper: () => {} }],
  ])("should throw naming the file when %s", (_, moduleExports) => {
    expect(() => getMigrationClass(moduleExports, path)).toThrow(
      `No migration class is exported by ${path}`
    )
  })
})
