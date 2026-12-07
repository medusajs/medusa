/**
 * `placeholderData` for configurable list tables: keeps the previous rows
 * while paginating or filtering, but drops them when `fields` changed, since
 * those rows may lack fields the new columns render.
 *
 * Expects the list query key shape `[..., "list", { query }]`.
 */
export const keepPreviousDataForFields =
  (fields: string) =>
  <TData>(
    previousData: TData | undefined,
    previousQuery?: { queryKey: readonly unknown[] }
  ): TData | undefined => {
    const lastKeyPart = previousQuery?.queryKey.at(-1) as
      | { query?: { fields?: string } }
      | undefined

    return lastKeyPart?.query?.fields === fields ? previousData : undefined
  }
