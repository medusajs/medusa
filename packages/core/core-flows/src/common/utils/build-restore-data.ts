import { isObject } from "@medusajs/framework/utils"

type Metadata = Record<string, unknown> | null | undefined

/**
 * Modules merge metadata on update, so writing the previous metadata back isn't enough
 * to undo an update: the keys it added must be cleared, which is done by setting them to "".
 */
export function buildRestoreMetadata<T extends Metadata>(
  previous: T,
  updated: unknown
): T {
  // Null isn't merged. It replaces the current metadata.
  if (!isObject(previous) || !isObject(updated)) {
    return previous
  }

  const addedKeys = Object.keys(updated).filter((key) => !(key in previous))

  return {
    ...previous,
    ...Object.fromEntries(addedKeys.map((key) => [key, ""])),
  }
}

/**
 * Builds the data that undoes `update` on an entity. It only has the entity's ID and the
 * fields that the update sets, so that restoring it leaves every other field untouched.
 */
export function buildRestoreData<T extends { id: string }>(
  previous: T,
  update: object
): T {
  const restoreData: Record<string, unknown> = { id: previous.id }

  for (const key of Object.keys(update)) {
    if (key in previous) {
      restoreData[key] =
        key === "metadata"
          ? buildRestoreMetadata(previous[key], update[key])
          : previous[key]
    }
  }

  return restoreData as T
}
