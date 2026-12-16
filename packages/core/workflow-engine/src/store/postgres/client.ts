import { createHash } from "crypto"

export interface QueryResult<Row = Record<string, any>> {
  rows: Row[]
  rowCount: number
}

/**
 * The only thing the Postgres store needs from a database driver.
 */
export interface SqlClient {
  query<Row = Record<string, any>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<Row>>
}

type PgLike = {
  query(
    sql: string | { name: string; text: string; values: unknown[] },
    params?: unknown[]
  ): Promise<{ rows: any[]; rowCount: number | null }>
}

type KnexLike = {
  raw(sql: string, bindings?: unknown[]): Promise<any>
  client?: object
}

type KnexPool = {
  acquireConnection?(): Promise<PgConnection>
  releaseConnection?(connection: PgConnection): Promise<unknown>
}

type PgConnection = {
  query(config: {
    name: string
    text: string
    values: unknown[]
  }): Promise<{ rows: any[]; rowCount: number | null }>
}

export interface SqlClientOptions {
  /**
   * Sends each statement as a named prepared statement, so Postgres plans it
   * once per connection instead of on every run. Off by default: connection
   * poolers in transaction mode need protocol-level prepared statements for
   * it, such as PgBouncer 1.21+ with `max_prepared_statements` set.
   */
  preparedStatements?: boolean
}

/**
 * The name of a statement's prepared form: the same for the same text.
 */
export function statementName(sql: string) {
  return `wf_${createHash("sha1").update(sql).digest("hex").slice(0, 24)}`
}

/**
 * Wraps a `pg` Pool or Client.
 */
export function fromPg(
  pool: PgLike,
  options: SqlClientOptions = {}
): SqlClient {
  return {
    async query(sql, params = []) {
      const result = options.preparedStatements
        ? await pool.query({
            name: statementName(sql),
            text: sql,
            values: params,
          })
        : await pool.query(sql, params)
      return { rows: result.rows, rowCount: result.rowCount ?? 0 }
    },
  }
}

/**
 * Wraps a knex instance. Placeholders are written `$1`, `$2`, ... and turned
 * into knex's `?` bindings. With `preparedStatements`, statements run on a
 * connection taken from knex's pool, as they are written.
 */
export function fromKnex(
  knex: KnexLike,
  options: SqlClientOptions = {}
): SqlClient {
  const pool = knex.client as KnexPool | undefined
  if (
    options.preparedStatements &&
    pool?.acquireConnection &&
    pool.releaseConnection
  ) {
    return {
      async query(sql, params = []) {
        const connection = await pool.acquireConnection!()
        try {
          const result = await connection.query({
            name: statementName(sql),
            text: sql,
            values: params,
          })
          return { rows: result.rows, rowCount: result.rowCount ?? 0 }
        } finally {
          await pool.releaseConnection!(connection)
        }
      },
    }
  }
  return {
    async query(sql, params = []) {
      const bindings: unknown[] = []
      const text = sql.replace(/\$(\d+)/g, (_match, index) => {
        bindings.push(params[Number(index) - 1])
        return "?"
      })
      const result = await knex.raw(text, bindings)
      return { rows: result.rows ?? [], rowCount: result.rowCount ?? 0 }
    },
  }
}
