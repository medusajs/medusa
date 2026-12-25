import { keepPreviousData } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { DataTable } from "../../../components/data-table"
import { useDeliveredEvents, useEventSummary } from "../../../hooks/api/events"
import { parseFilterParam } from "../../../hooks/table/query"
import { useQueryParams } from "../../../hooks/use-query-params"
import { EVENTS_PAGE_SIZE, EVENTS_PATH } from "../common/constants"
import { EventsUnsupported } from "../common/events-unsupported"
import { useFinishedEventTableFilters } from "../common/use-finished-event-table-filters"
import { useDeliveredEventTableColumns } from "./use-delivered-event-table-columns"

export const DeliveredEventList = () => {
  const { t } = useTranslation()
  const raw = useQueryParams([
    "order",
    "offset",
    "name",
    "subscriber_id",
    "delivered_at",
  ])
  const offset = raw.offset ? parseInt(raw.offset) : 0

  const summaryQuery = useEventSummary()
  const { summary } = summaryQuery
  const eventsQuery = useDeliveredEvents(
    {
      limit: EVENTS_PAGE_SIZE,
      offset: Number.isNaN(offset) ? 0 : offset,
      order: raw.order === "delivered_at" ? "delivered_at" : "-delivered_at",
      name: parseFilterParam(raw.name),
      subscriber_id: parseFilterParam(raw.subscriber_id),
      delivered_at: parseFilterParam(raw.delivered_at),
    },
    { placeholderData: keepPreviousData, enabled: !!summary }
  )

  const columns = useDeliveredEventTableColumns()
  const filters = useFinishedEventTableFilters({
    id: "delivered_at",
    label: t("events.fields.deliveredAt"),
  })

  if (summaryQuery.isError) {
    throw summaryQuery.error
  }
  if (eventsQuery.isError) {
    throw eventsQuery.error
  }
  if (summary === null) {
    return <EventsUnsupported />
  }

  const deliveredRetentionMinutes = summary?.delivered_retention_minutes
  const emptyState = deliveredRetentionMinutes ? "empty" : "off"

  return (
    <DataTable
      data={eventsQuery.events}
      columns={columns}
      filters={filters}
      getRowId={(row) => row.id}
      rowHref={(row) => `${EVENTS_PATH}/delivered/${row.id}`}
      rowCount={eventsQuery.count}
      pageSize={EVENTS_PAGE_SIZE}
      isLoading={eventsQuery.isPending}
      enableSearch={false}
      subHeading={
        deliveredRetentionMinutes
          ? t("events.delivered.keptFor", { count: deliveredRetentionMinutes })
          : undefined
      }
      // By hand: polling would keep an idle database awake.
      action={{
        label: t("events.actions.refresh"),
        onClick: () => eventsQuery.refetch(),
        disabled: eventsQuery.isFetching,
      }}
      emptyState={{
        empty: {
          heading: t(`events.delivered.${emptyState}.heading`),
          description: t(`events.delivered.${emptyState}.description`),
        },
        filtered: {
          heading: t("events.delivered.filtered.heading"),
          description: t("events.delivered.filtered.description"),
        },
      }}
    />
  )
}
