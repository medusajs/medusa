/**
 * Whether a value can be stored in the build manifest and read back exactly
 * as the app built it: strings, finite numbers, booleans, null, arrays and
 * plain objects, nested any way without cycles.
 *
 * A JSON round trip alone is not enough: `JSON.stringify` silently drops
 * functions and symbols in objects, turns them and `undefined` into `null` in
 * arrays, turns `NaN` and `Infinity` into `null`, and turns class instances
 * (`Date`, `RegExp`, `Map`, ...) into strings or `{}`. A config holding any of
 * them would reach the app incomplete, without an error.
 *
 * An object property set to `undefined` is accepted: it is dropped, which
 * reads the same as a missing property.
 */
export function isPlainData(value: unknown): boolean {
  const ancestors = new Set<object>()

  const walk = (current: unknown, inObject: boolean): boolean => {
    if (
      current === null ||
      typeof current === "string" ||
      typeof current === "boolean"
    ) {
      return true
    }
    if (typeof current === "number") {
      return Number.isFinite(current)
    }
    if (current === undefined) {
      return inObject
    }
    // Functions, symbols and bigints
    if (typeof current !== "object") {
      return false
    }

    if (ancestors.has(current)) {
      return false
    }

    const isArray = Array.isArray(current)
    if (!isArray) {
      const prototype = Object.getPrototypeOf(current)
      if (prototype !== Object.prototype && prototype !== null) {
        return false
      }
      if (Object.getOwnPropertySymbols(current).length) {
        return false
      }
    }

    ancestors.add(current)
    const plain = isArray
      ? (current as unknown[]).every((item) => walk(item, false))
      : Object.values(current).every((item) => walk(item, true))
    ancestors.delete(current)
    return plain
  }

  return walk(value, false)
}
