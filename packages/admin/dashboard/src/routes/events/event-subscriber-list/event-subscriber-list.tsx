import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { DataTable } from "../../../components/data-table"
import { useEventSubscribers } from "../../../hooks/api/events"
import { useQueryParams } from "../../../hooks/use-query-params"
import { EVENTS_PAGE_SIZE } from "../common/constants"
import { filterSubscribers } from "./filter-subscribers"
import { useEventSubscriberTableColumns } from "./use-event-subscriber-table-columns"

export const EventSubscriberList = () => {
  const { t } = useTranslation()
  const { q, offset } = useQueryParams(["q", "offset"])
  const { subscribers, isPending, isError, error } = useEventSubscribers()
  const columns = useEventSubscriberTableColumns()

  // One subscriber can be registered several times without an ID, and rows need
  // a key.
  const rows = useMemo(
    () =>
      filterSubscribers(subscribers ?? [], q).map((subscriber, index) => ({
        ...subscriber,
        key: String(index),
      })),
    [subscribers, q]
  )

  if (isError) {
    throw error
  }

  const start = offset ? parseInt(offset) || 0 : 0

  return (
    <DataTable
      data={rows.slice(start, start + EVENTS_PAGE_SIZE)}
      columns={columns}
      getRowId={(row) => (row as (typeof rows)[number]).key}
      rowCount={rows.length}
      pageSize={EVENTS_PAGE_SIZE}
      isLoading={isPending}
      subHeading={t("events.subscribers.subtitle")}
      emptyState={{
        empty: {
          heading: t("events.subscribers.empty.heading"),
          description: t("events.subscribers.empty.description"),
        },
        filtered: {
          heading: t("events.subscribers.filtered.heading"),
          description: t("events.subscribers.filtered.description"),
        },
      }}
    />
  )
}
