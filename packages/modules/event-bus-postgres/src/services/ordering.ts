import { MedusaError } from "@medusajs/framework/utils"
import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import { LOCK_ORDERING_KEYS, PROMOTE_HEADS } from "./sql"

/**
 * The most ordering keys one transaction locks. Each lock takes a slot in the
 * server's shared lock table (`max_locks_per_transaction` per connection), so
 * a change to more keys is split into transactions by key.
 */
export const MAX_KEYS_PER_TRANSACTION = 500
const LOCK_NOT_AVAILABLE = "55P03"

/**
 * Runs `run` in a transaction, with a client bound to it.
 */
export type Transaction = <T>(
  run: (client: SqlClient) => Promise<T>
) => Promise<T>

/**
 * Splits `keys` into batches that one transaction can lock.
 */
export function keyBatches(keys: string[]): string[][] {
  const batches: string[][] = []
  for (let i = 0; i < keys.length; i += MAX_KEYS_PER_TRANSACTION) {
    batches.push(keys.slice(i, i + MAX_KEYS_PER_TRANSACTION))
  }
  return batches
}

/**
 * Runs `run` in a transaction that holds the locks of `keys`, at most
 * `MAX_KEYS_PER_TRANSACTION`, then makes the first waiting row of each key
 * without a head pending. Every change to a key's queue goes through here, so
 * a key never loses its head nor gets two. Returns how many rows became
 * pending, and what `run` returned.
 */
export async function withOrderingKeys<T>(
  transaction: Transaction,
  keys: string[],
  run: (client: SqlClient) => Promise<T>
): Promise<{ result: T; promoted: number }> {
  if (keys.length > MAX_KEYS_PER_TRANSACTION) {
    throw new MedusaError(
      MedusaError.Types.INVALID_ARGUMENT,
      `Event bus: a transaction locks at most ${MAX_KEYS_PER_TRANSACTION} ordering keys, got ${keys.length}`
    )
  }
  return await transaction(async (client) => {
    try {
      await client.query(LOCK_ORDERING_KEYS, [keys])
    } catch (error) {
      if ((error as { code?: string }).code === LOCK_NOT_AVAILABLE) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          `Event bus: timed out waiting for the lock of ${keys.length} ordering key(s) (${keys
            .slice(0, 3)
            .join(
              ", "
            )}${keys.length > 3 ? ", ..." : ""}): other emits or deliveries of those keys hold it. Raise orderingLockTimeoutMs if a key is that busy.`
        )
      }
      throw error
    }
    const result = await run(client)
    const { rowCount } = await client.query(PROMOTE_HEADS, [keys])
    return { result, promoted: rowCount }
  })
}

/**
 * Gives a head to each of `keys` that has waiting rows and none, a batch of
 * keys per transaction. Returns how many rows became pending.
 */
export async function promoteHeads(
  transaction: Transaction,
  keys: string[]
): Promise<number> {
  let promoted = 0
  for (const batch of keyBatches(keys)) {
    promoted += (await withOrderingKeys(transaction, batch, async () => {}))
      .promoted
  }
  return promoted
}
