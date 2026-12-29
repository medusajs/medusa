import { RawQueryFragment } from "@medusajs/deps/mikro-orm/core"
import { MedusaError } from "../../common/errors"

export function assertSafeQueryKey(key: string): void {
  if (key.includes("?") && !RawQueryFragment.isKnownFragment(key)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid query key: "${key}". Query keys can't contain "?"`
    )
  }
}

/**
 * Refuses criteria (filters, order, having...) with a `?` in one of its keys, at any depth.
 *
 * Keys end up as quoted identifiers in the SQL query, but the ORM still replaces a `?` or `??`
 * inside them with the next bound value, which lets that value run as SQL.
 */
export function assertSafeQueryKeys(criteria: unknown): void {
  if (Array.isArray(criteria)) {
    criteria.forEach(assertSafeQueryKeys)
    return
  }

  if (!isPlainObject(criteria)) {
    return
  }

  for (const [key, value] of Object.entries(criteria)) {
    assertSafeQueryKey(key)
    assertSafeQueryKeys(value)
  }
}

// `isObject` relies on `constructor.name`, which an own "constructor" key in the criteria can override.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false
  }

  const prototype = Object.getPrototypeOf(value)
  return prototype === null || Object.getPrototypeOf(prototype) === null
}
