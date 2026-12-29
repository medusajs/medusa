import { Context } from "@medusajs/types"
import { isString, MedusaError } from "../common"

type UpdateWithId<TData> = TData & { id: string }

type UpdateWithSelector<TData> = {
  selector: Record<string, any>
  data: TData
}

/**
 * Resolves an array of `{ id, ...data }` and `{ selector, data }` updates to a
 * single `{ id, ...data }` entry per record. When several updates target the
 * same record, they're merged and the later ones take precedence.
 *
 * @param input - The updates to resolve.
 * @param service - The internal service used to find the records matching a selector.
 * @param sharedContext - The shared context to run the queries in.
 *
 * @since 2.25.8
 */
export async function normalizeBulkUpdateInput<TData extends object>(
  input: (UpdateWithId<TData> | UpdateWithSelector<TData>)[],
  service: {
    list(
      filters: any,
      config: any,
      sharedContext?: Context
    ): Promise<{ id: string }[]>
  },
  sharedContext: Context = {}
): Promise<UpdateWithId<TData>[]> {
  const updates = new Map<string, UpdateWithId<TData>>()

  const addUpdate = (id: string, data: TData) => {
    updates.set(id, { ...updates.get(id), ...data, id })
  }

  for (const update of input) {
    if ("selector" in update) {
      const { selector, data } = update as UpdateWithSelector<TData>
      if (
        !selector ||
        typeof selector !== "object" ||
        Array.isArray(selector)
      ) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `"selector" must be an object of filters. Pass an empty object to update all records.`
        )
      }

      const records = await service.list(selector, {}, sharedContext)
      records.forEach((record) => addUpdate(record.id, data))
      continue
    }

    if (!isString(update?.id)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Each update must have either an "id" or a "selector"`
      )
    }

    addUpdate(update.id, update)
  }

  return [...updates.values()]
}
