import { useSearchParams } from "react-router-dom"
import { TableAdapter } from "../../../lib/table/table-adapters"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { parsePrefixedQueryParams } from "./parse-prefixed-query-params"

/**
 * Builds the query an export drawer sends, from the filters of the list table
 * it was opened from.
 *
 * With `view_configurations` on, the configurable table keeps its filters in
 * `<adapter.queryPrefix>_*` URL params, so they're parsed from there.
 * Otherwise the legacy table's query is returned as is.
 *
 * @param adapter - The configurable table's adapter.
 * @param legacyQuery - The query built by the legacy table's query hook.
 */
export const useTableExportQuery = <T extends Record<string, any>>(
  adapter: TableAdapter<any>,
  legacyQuery: T
): T => {
  const isViewConfigEnabled = useFeatureFlag("view_configurations")
  const [searchParams] = useSearchParams()

  if (isViewConfigEnabled) {
    return parsePrefixedQueryParams(
      searchParams,
      adapter.queryPrefix ?? ""
    ) as T
  }

  return legacyQuery
}
