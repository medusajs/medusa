import { Constructor } from "@medusajs/types"
import { Migration } from "@medusajs/deps/mikro-orm/migrations"

const isClass = (value: unknown): value is Constructor<Migration> =>
  typeof value === "function" && !!value.prototype

/**
 * Picks the migration class among the exports of a migration file. Its position
 * can't be relied on: it differs between an ES module namespace, whose keys are
 * sorted by name, and a bundled build, where they keep the order of the file.
 */
export function getMigrationClass(
  moduleExports: Record<string, any>,
  path: string
): Constructor<Migration> {
  const values = Object.values(moduleExports)
  const defaultExport = moduleExports.default
  const candidates = [
    ...values,
    ...(defaultExport && typeof defaultExport === "object"
      ? Object.values(defaultExport)
      : []),
  ].filter(isClass)

  const migrationClass =
    candidates.find((value) => value.prototype instanceof Migration) ??
    // Extends the class of another copy of mikro-orm
    candidates.find((value) => typeof value.prototype.up === "function") ??
    (isClass(values[0]) ? values[0] : undefined)

  if (!migrationClass) {
    throw new Error(`No migration class is exported by ${path}`)
  }

  return migrationClass
}
