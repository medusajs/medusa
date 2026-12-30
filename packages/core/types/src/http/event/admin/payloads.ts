import { AdminFailedEventFilters } from "./queries"

/**
 * The failed events to retry. Pass either `filters` or `all`, so that an empty
 * request doesn't retry everything.
 */
export type AdminRetryFailedEvents =
  { filters: AdminFailedEventFilters } | { all: true }

export interface AdminDiscardFailedEvents {
  /**
   * The IDs of the failed events to delete.
   */
  ids: string[]
}
