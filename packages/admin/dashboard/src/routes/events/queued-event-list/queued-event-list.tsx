import { HttpTypes } from "@medusajs/types"
import { createDataTableFilterHelper } from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { DataTable } from "../../../components/data-table"
import {
  useEventSubscribers,
  useEventSummary,
  useQueuedEvents,
} from "../../../hooks/api/events"
import { parseFilterParam } from "../../../hooks/table/query"
import { useQueryParams } from "../../../hooks/use-query-params"
import { EVENTS_PAGE_SIZE, QUEUED_EVENT_STATES } from "../common/constants"
import { EventsUnsupported } from "../common/events-unsupported"
import { getEventNames } from "../common/get-event-names"
import { QueueSummary } from "./queue-summary"
import { useQueuedEventTableColumns } from "./use-queued-event-table-columns"

const filterHelper = createDataTableFilterHelper<HttpTypes.AdminQueuedEvent>()

export const QueuedEventList = () => {
  const { t, i18n } = useTranslation()
  const raw = useQueryParams(["offset", "name", "state", "ordering_key"])
  const offset = raw.offset ? parseInt(raw.offset) : 0

  const summaryQuery = useEventSummary()
  const { summary } = summaryQuery
  const eventsQuery = useQueuedEvents(
    {
      limit: EVENTS_PAGE_SIZE,
      offset: Number.isNaN(offset) ? 0 : offset,
      name: parseFilterParam(raw.name),
      state: parseFilterParam(raw.state),
      ordering_key: parseFilterParam(raw.ordering_key),
    },
    { placeholderData: keepPreviousData, enabled: !!summary }
  )
  const { subscribers } = useEventSubscribers()

  const columns = useQueuedEventTableColumns()
  const filters = useMemo(
    () => [
      filterHelper.accessor("state", {
        type: "multiselect",
        label: t("events.fields.state"),
        options: QUEUED_EVENT_STATES.map((state) => ({
          label: t(`events.queue.state.${state}`),
          value: state,
        })),
      }),
      filterHelper.accessor("name", {
        type: "multiselect",
        searchable: true,
        label: t("events.fields.event"),
        options: getEventNames(subscribers).map((name) => ({
          label: name,
          value: name,
        })),
      }),
      filterHelper.accessor("ordering_key", {
        type: "string",
        label: t("events.fields.orderingKey"),
      }),
    ],
    [subscribers, t]
  )

  if (summaryQuery.isError) {
    throw summaryQuery.error
  }
  if (eventsQuery.isError) {
    throw eventsQuery.error
  }
  if (summary === null) {
    return <EventsUnsupported />
  }

  const refresh = () =>
    Promise.all([summaryQuery.refetch(), eventsQuery.refetch()])

  return (
    <>
      {summary && <QueueSummary summary={summary} />}
      <DataTable
        data={eventsQuery.events}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.id}
        rowCount={eventsQuery.count}
        pageSize={EVENTS_PAGE_SIZE}
        isLoading={eventsQuery.isPending}
        enableSearch={false}
        subHeading={
          eventsQuery.dataUpdatedAt
            ? t("events.queue.updatedAt", {
                time: new Date(eventsQuery.dataUpdatedAt).toLocaleTimeString(
                  i18n.language
                ),
              })
            : undefined
        }
        // By hand: polling would keep an idle database awake.
        action={{
          label: t("events.actions.refresh"),
          onClick: refresh,
          disabled: summaryQuery.isFetching || eventsQuery.isFetching,
        }}
        emptyState={{
          empty: {
            heading: t("events.queue.empty.heading"),
            description: t("events.queue.empty.description"),
          },
          filtered: {
            heading: t("events.queue.filtered.heading"),
            description: t("events.queue.filtered.description"),
          },
        }}
      />
    </>
  )
}
