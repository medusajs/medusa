/**
 * Stands in for MikroORM's `Migration` (mapped in jest.config.js), so the
 * workflows module's migrations can run here without `@medusajs/framework`,
 * which depends on this package.
 */
export class Migration {
  private readonly statements: string[] = []

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  constructor(..._args: unknown[]) {}

  addSql(sql: string) {
    this.statements.push(sql)
  }

  getQueries() {
    return this.statements
  }
}
