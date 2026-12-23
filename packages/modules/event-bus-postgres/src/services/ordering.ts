import { MedusaError } from "@medusajs/framework/utils"
import type { SqlClient } from "@medusajs/framework/utils/distributed-dispatcher"
import {
  LIMIT_LOCK_WAIT,
  LOCK_ORDERING_KEYS,
  PROMOTE_HEADS,
  TRY_LOCK_ORDERING_KEYS,
} from "./sql"

/**
 * The most ordering keys one transaction locks. Each lock takes a slot in the
 * server's shared lock table (`max_locks_per_transaction` per connection), so
 * a change to more keys is split into transactions by key.
 */
export const MAX_KEYS_PER_TRANSACTION = 500
// The statement timeout, or a `lock_timeout` the database or role sets.
const LOCK_WAIT_ERRORS = ["57014", "55P03"]
const MAX_TIMEOUT_MS = 2 ** 31 - 1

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
 * Another transaction held an ordering key's lock for longer than the limit.
 * Nothing was changed.
 */
export class OrderingLockTimeoutError extends MedusaError {
  constructor(keys: string[]) {
    super(
      MedusaError.Types.CONFLICT,
      `Event bus: timed out waiting for the lock of ${keys.length} ordering key(s) (${keys
        .slice(0, 3)
        .join(
          ", "
        )}${keys.length > 3 ? ", ..." : ""}): other emits or deliveries of those keys hold it. Raise orderingLockTimeoutMs if a key is that busy.`
    )
  }
}

/**
 * Runs `run` in a transaction that holds the locks of `keys`, at most
 * `MAX_KEYS_PER_TRANSACTION`, then makes the first waiting row of each key
 * without a head pending. Every change to a key's queue goes through here, so
 * a key never loses its head nor gets two. Returns how many rows became
 * pending, and what `run` returned. Fails with an `OrderingLockTimeoutError`
 * if the locks take longer than `lockTimeoutMs` in all.
 */
export async function withOrderingKeys<T>(
  transaction: Transaction,
  keys: string[],
  lockTimeoutMs: number,
  run: (client: SqlClient) => Promise<T>
): Promise<{ result: T; promoted: number }> {
  if (keys.length > MAX_KEYS_PER_TRANSACTION) {
    throw new MedusaError(
      MedusaError.Types.INVALID_ARGUMENT,
      `Event bus: a transaction locks at most ${MAX_KEYS_PER_TRANSACTION} ordering keys, got ${keys.length}`
    )
  }
  return await transaction(async (client) => {
    await lockKeys(client, keys, lockTimeoutMs)
    const result = await run(client)
    const { rowCount } = await client.query(PROMOTE_HEADS, [keys])
    return { result, promoted: rowCount }
  })
}

async function lockKeys(
  client: SqlClient,
  keys: string[],
  lockTimeoutMs: number
) {
  // A free lock, the usual case for one key, needs no limit on the wait.
  if (
    keys.length === 1 &&
    (await client.query(TRY_LOCK_ORDERING_KEYS, [keys])).rows.length
  ) {
    return
  }
  const { rows } = await client.query<{ previous: string }>(LIMIT_LOCK_WAIT, [
    String(Math.min(Math.ceil(lockTimeoutMs), MAX_TIMEOUT_MS)),
  ])
  try {
    await client.query(LOCK_ORDERING_KEYS, [keys, rows[0]?.previous ?? "0"])
  } catch (error) {
    if (LOCK_WAIT_ERRORS.includes((error as { code?: string }).code ?? "")) {
      throw new OrderingLockTimeoutError(keys)
    }
    throw error
  }
}

/**
 * Runs `run`, up to `attempts` times while it times out on ordering keys.
 */
export async function retryLockTimeouts<T>(
  attempts: number,
  run: () => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (!(error instanceof OrderingLockTimeoutError) || attempt >= attempts) {
        throw error
      }
    }
  }
}

/**
 * Gives a head to each of `keys` that has waiting rows and none, a batch of
 * keys per transaction. Skips a key whose lock is taken: whoever holds it
 * promotes its head. Returns how many rows became pending.
 */
export async function promoteHeads(
  transaction: Transaction,
  keys: string[]
): Promise<number> {
  let promoted = 0
  for (const batch of keyBatches(keys)) {
    promoted += await transaction(async (client) => {
      const { rows } = await client.query<{ key: string }>(
        TRY_LOCK_ORDERING_KEYS,
        [batch]
      )
      return rows.length
        ? (await client.query(PROMOTE_HEADS, [rows.map(({ key }) => key)]))
            .rowCount
        : 0
    })
  }
  return promoted
}
