type Entry = {
  value: unknown
  users: number
  close: () => Promise<void> | void
}

const entries = new Map<string, Entry>()

export interface SharedHandle<T> {
  value: T
  /**
   * Gives the value back. The last user to release it closes it. Calling it
   * again does nothing.
   */
  release(): Promise<void>
}

/**
 * Hands every caller in this process the same value for the same key, so
 * consumers of one database share one notifier and one pool. `create` runs
 * for the first caller only, and that caller's settings apply to everyone.
 * When `create` returns undefined, nothing is kept: the next caller creates
 * again.
 */
export function acquireShared<T>(
  key: string,
  create: () => T,
  close: (value: NonNullable<T>) => Promise<void> | void
): SharedHandle<T> {
  let entry = entries.get(key)
  if (!entry) {
    const value = create()
    if (value === undefined || value === null) {
      return { value, release: async () => {} }
    }
    entry = { value, users: 0, close: () => close(value) }
    entries.set(key, entry)
  }
  entry.users++
  const acquired = entry
  let released = false
  return {
    value: acquired.value as T,
    async release() {
      if (released) {
        return
      }
      released = true
      if (--acquired.users > 0) {
        return
      }
      if (entries.get(key) === acquired) {
        entries.delete(key)
      }
      await acquired.close()
    },
  }
}
