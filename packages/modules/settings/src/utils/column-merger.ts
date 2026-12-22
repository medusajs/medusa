import { SettingsTypes } from "@medusajs/framework/types"
import { generateEntityColumns, ViewConfigurationColumn } from "./column-generator"
import { EntityDiscoveryService } from "./entity-discovery"

/**
 * Merge newly registered default-visible computed columns into a saved system
 * default view.
 *
 * A system default view saved before a column was registered (via
 * `entityOverrides.computedColumns` with `defaultVisible: true`,
 * `registerComputedColumns`, or a new built-in column) does not list the
 * column in its `column_order` / `visible_columns`, so the dashboard hides it
 * even though it would be visible in a freshly generated default view.
 *
 * This helper adds those columns to a copy of the view at read time, without
 * persisting anything:
 * - A column that is in `column_order` but not in `visible_columns` is
 *   intentionally hidden and is never re-added.
 * - A column unknown to the view (in neither list) is added as visible.
 * - When the saved `column_order` still follows the default ordering, new
 *   columns are inserted at their `default_order` position (so a configured
 *   `defaultFieldOrdering` is honored); otherwise they are appended at the end.
 *
 * @param entityDiscovery - The entity discovery service.
 * @param entityKey - The entity the view belongs to (resolved to a known
 * entity; anything else returns the view unchanged).
 * @param viewConfiguration - The saved system default view to merge into.
 * @returns A merged copy of the view, or the view unchanged when nothing has
 * to be merged.
 */
export function mergeDefaultVisibleColumns(
  entityDiscovery: EntityDiscoveryService,
  entityKey: string,
  viewConfiguration: SettingsTypes.ViewConfigurationDTO
): SettingsTypes.ViewConfigurationDTO {
  const entity = entityDiscovery.getEntity(entityKey)
  if (!entity) {
    return viewConfiguration
  }

  const generated = generateEntityColumns(entityDiscovery, entity.name)
  if (!generated) {
    return viewConfiguration
  }

  const orderMap = new Map<string, number>(
    generated.map(
      (column): [string, number] => [column.id, column.default_order ?? 0]
    )
  )

  const configuration = viewConfiguration.configuration ?? {}
  const savedOrder = configuration.column_order ?? []
  const savedVisible = configuration.visible_columns ?? []
  // Columns the view knows about: ordered ones (visible or hidden) and the
  // visible-only ones.
  const knownInView = new Set([...savedOrder, ...savedVisible])

  // Newly registered columns that are visible by default and unknown to the
  // view. Hidden columns (in `column_order` but not `visible_columns`) are
  // known and stay out.
  const newColumns: ViewConfigurationColumn[] = generated
    .filter((column) => column.default_visible && !knownInView.has(column.id))
    .sort((a, b) => (a.default_order ?? 0) - (b.default_order ?? 0))

  if (newColumns.length === 0) {
    return viewConfiguration
  }

  // Insert at the default-order position only when the saved order still
  // follows it (every saved column is a known generated column and the
  // default orders are non-decreasing); otherwise append at the end.
  const orderValues = savedOrder.map((id) => orderMap.get(id))
  const isDefaultOrdered =
    savedOrder.every((id) => orderMap.has(id)) &&
    orderValues.every(
      (value, index) =>
        index === 0 || (orderValues[index - 1] ?? 0) <= (value ?? 0)
    )

  const mergedOrder = [...savedOrder]
  for (const column of newColumns) {
    let insertAt = -1
    if (isDefaultOrdered) {
      insertAt = mergedOrder.findIndex(
        (id) => (orderMap.get(id) ?? 0) > (column.default_order ?? 0)
      )
    }
    mergedOrder.splice(
      insertAt === -1 ? mergedOrder.length : insertAt,
      0,
      column.id
    )
  }

  return {
    ...viewConfiguration,
    configuration: {
      ...configuration,
      visible_columns: [...savedVisible, ...newColumns.map((c) => c.id)],
      column_order: mergedOrder,
    },
  }
}
