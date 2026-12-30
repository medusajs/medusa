const DATE_TAG = "$wfDate"
const BIGINT_TAG = "$wfBigInt"
// Wraps a user object that has a tag as its only key, as `[key, value]`.
const ESCAPED_TAG = "$wfEscaped"

/**
 * JSON that keeps `Date` and `BigInt` values, and the message, name and stack
 * of errors. Anything with `toJSON` goes through it, as with
 * `JSON.stringify`.
 */
export function serialize(value: unknown): string {
  return JSON.stringify(value, function (this: any, key: string, current) {
    const original = this[key]
    if (original instanceof Error) {
      return serializeError(original)
    }
    if (original instanceof Date) {
      return {
        [DATE_TAG]: Number.isNaN(original.getTime())
          ? "Invalid Date"
          : original.toISOString(),
      }
    }
    if (typeof original === "bigint") {
      return { [BIGINT_TAG]: original.toString() }
    }
    const tag = singleTag(current)
    if (tag) {
      return { [ESCAPED_TAG]: [tag, current[tag]] }
    }
    return current
  })
}

export function deserialize<T = unknown>(text: string): T {
  return JSON.parse(text, (_key, value) => {
    switch (singleTag(value)) {
      case DATE_TAG:
        return new Date(value[DATE_TAG])
      case BIGINT_TAG:
        return BigInt(value[BIGINT_TAG])
      case ESCAPED_TAG:
        return { [value[ESCAPED_TAG][0]]: value[ESCAPED_TAG][1] }
    }
    return value
  })
}

function singleTag(value: any): string | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return
  }
  const tag =
    DATE_TAG in value
      ? DATE_TAG
      : BIGINT_TAG in value
        ? BIGINT_TAG
        : ESCAPED_TAG in value
          ? ESCAPED_TAG
          : undefined
  return tag && Object.keys(value).length === 1 ? tag : undefined
}

export function cloneValue<T>(value: T): T {
  if (value === undefined) {
    return value
  }
  return deserialize<T>(serialize(value))
}

// An error larger than this keeps only its name, the start of its message and
// its stack.
const MAX_ERROR_BYTES = 1024 * 1024
const MAX_ERROR_TEXT = 10_000

export function serializeError(error: unknown): {
  name?: string
  message: string
  stack?: string
  [key: string]: unknown
} {
  const serialized = serializeErrorFully(error)
  if (Buffer.byteLength(serialize(serialized)) <= MAX_ERROR_BYTES) {
    return serialized
  }
  return {
    name: serialized.name,
    message: serialized.message.slice(0, MAX_ERROR_TEXT),
    stack: serialized.stack?.slice(0, MAX_ERROR_TEXT),
    truncated: true,
  }
}

/**
 * The bytes a value takes once serialized, or the error that stops it from
 * being serialized.
 */
export function serializedSize(value: unknown): number | Error {
  try {
    const text = serialize(value)
    return text === undefined ? 0 : Buffer.byteLength(text)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
}

function serializeErrorFully(error: unknown): {
  name?: string
  message: string
  stack?: string
  [key: string]: unknown
} {
  if (error instanceof Error) {
    const result = cloneProperties(error)
    result.name ??= error.name
    result.message = error.message
    result.stack = error.stack
    return result as any
  }

  if (error && typeof error === "object") {
    const message = (error as any).message
    const result = cloneProperties(error)
    result.message =
      typeof message === "string"
        ? message
        : message !== undefined
          ? String(message)
          : describeObject(error)
    return result as any
  }

  return { message: String(error) }
}

/**
 * The own properties that can be serialized. A property that can't (a
 * circular HTTP request, for example) is left out.
 */
function cloneProperties(value: object): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const key of Object.getOwnPropertyNames(value)) {
    const property = (value as any)[key]
    if (typeof property === "function") {
      continue
    }
    try {
      result[key] = cloneValue(property)
    } catch {}
  }
  return result
}

function describeObject(value: object): string {
  try {
    return serialize(value)
  } catch {
    return "Unknown non-serializable error"
  }
}

export function deserializeError(error: {
  name?: string
  message: string
  stack?: string
  [key: string]: unknown
}): Error {
  const result = new Error(error.message)
  Object.assign(result, error)
  return result
}
