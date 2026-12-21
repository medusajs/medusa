import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import { LOCK_ORDERING_KEYS, PROMOTE_HEADS } from "./sql"

/**
 * Runs `run` in a transaction, with a client bound to it.
 */
export type Transaction = <T>(
  run: (client: SqlClient) => Promise<T>
) => Promise<T>

/**
 * Runs `run` in a transaction that holds the locks of `keys`, then makes the
 * first waiting row of each key without a head pending. Every change to a
 * key's queue goes through here, so a key never loses its head nor gets two.
 * Returns how many rows became pending, and what `run` returned.
 */
export async function withOrderingKeys<T>(
  transaction: Transaction,
  keys: string[],
  run: (client: SqlClient) => Promise<T>
): Promise<{ result: T; promoted: number }> {
  return await transaction(async (client) => {
    await client.query(LOCK_ORDERING_KEYS, [keys])
    const result = await run(client)
    const { rowCount } = await client.query(PROMOTE_HEADS, [keys])
    return { result, promoted: rowCount }
  })
}

/**
 * Gives a head to each of `keys` that has waiting rows and none. Returns how
 * many rows became pending.
 */
export async function promoteHeads(
  transaction: Transaction,
  keys: string[]
): Promise<number> {
  const { promoted } = await withOrderingKeys(transaction, keys, async () => {})
  return promoted
}
