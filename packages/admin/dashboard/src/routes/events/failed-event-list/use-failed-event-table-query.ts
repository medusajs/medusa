import { HttpTypes } from "@medusajs/types"

import { parseFilterParam } from "../../../hooks/table/query"
import { useQueryParams } from "../../../hooks/use-query-params"
import { EVENTS_PAGE_SIZE } from "../common/constants"

const FAILED_EVENT_QUERY_KEYS = [
  "order",
  "offset",
  "name",
  "subscriber_id",
  "failed_at",
] as const

type FailedEventQueryKey = (typeof FAILED_EVENT_QUERY_KEYS)[number]

export const buildFailedEventParams = (
  raw: Partial<Record<FailedEventQueryKey, string | undefined>>
) => {
  const offset = raw.offset ? parseInt(raw.offset) : 0
  const filters: HttpTypes.AdminFailedEventFilters = {
    name: parseFilterParam(raw.name),
    subscriber_id: parseFilterParam(raw.subscriber_id),
    failed_at: parseFilterParam(raw.failed_at),
  }
  const hasFilters = Object.values(filters).some((value) => value !== undefined)

  return {
    searchParams: {
      ...filters,
      limit: EVENTS_PAGE_SIZE,
      offset: Number.isNaN(offset) ? 0 : offset,
      order: raw.order === "failed_at" ? "failed_at" : "-failed_at",
    } satisfies HttpTypes.AdminFailedEventListParams,
    hasFilters,
    /**
     * What "retry all" applies to: the events the filters show.
     */
    selection: (hasFilters
      ? { filters }
      : { all: true }) satisfies HttpTypes.AdminRetryFailedEvents,
  }
}

export const useFailedEventTableQuery = () =>
  buildFailedEventParams(useQueryParams([...FAILED_EVENT_QUERY_KEYS]))
