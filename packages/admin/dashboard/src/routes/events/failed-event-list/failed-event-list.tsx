import { HttpTypes } from "@medusajs/types"
import { DataTableRowSelectionState, toast, usePrompt } from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { DataTable } from "../../../components/data-table"
import {
  useDiscardFailedEvents,
  useEventSummary,
  useFailedEvents,
} from "../../../hooks/api/events"
import { useEventPermissions } from "../../../hooks/use-resource-permissions"
import { EVENTS_PAGE_SIZE, EVENTS_PATH } from "../common/constants"
import { EventsUnsupported } from "../common/events-unsupported"
import { RetryEventsPrompt } from "../common/retry-events-prompt"
import { useFailedEventTableColumns } from "./use-failed-event-table-columns"
import { useFailedEventTableFilters } from "./use-failed-event-table-filters"
import { useFailedEventTableQuery } from "./use-failed-event-table-query"

export const FailedEventList = () => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { canUpdate: canRetry, canDelete: canDiscard } = useEventPermissions()
  const { searchParams, hasFilters, selection } = useFailedEventTableQuery()
  const [selected, setSelected] = useState<DataTableRowSelectionState>({})
  const [toRetry, setToRetry] =
    useState<HttpTypes.AdminRetryFailedEvents | null>(null)

  const {
    summary,
    isError: isSummaryError,
    error: summaryError,
  } = useEventSummary()
  const { events, count, isPending, isError, error } = useFailedEvents(
    searchParams,
    { placeholderData: keepPreviousData, enabled: !!summary }
  )
  const { mutateAsync: discard } = useDiscardFailedEvents()

  const columns = useFailedEventTableColumns({
    selectable: canRetry || canDiscard,
  })
  const filters = useFailedEventTableFilters()

  // Otherwise the bulk actions would apply to events that aren't shown.
  const selectionKey = JSON.stringify(selection)
  useEffect(() => setSelected({}), [selectionKey])

  if (isSummaryError) {
    throw summaryError
  }
  if (isError) {
    throw error
  }
  if (summary === null) {
    return <EventsUnsupported />
  }

  const handleDiscard = async (ids: string[]) => {
    const confirmed = await prompt({
      title: t("events.discard.title", { count: ids.length }),
      description: t("events.discard.description", { count: ids.length }),
      confirmText: t("events.actions.discard"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) {
      return
    }

    await discard(ids, {
      onSuccess: ({ ids: discarded }) => {
        toast.success(t("events.discard.success", { count: discarded.length }))
        setSelected({})
      },
      onError: (e) => {
        toast.error(e.message)
      },
    })
  }

  return (
    <>
      <DataTable
        data={events}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.id}
        rowHref={(row) => `${EVENTS_PATH}/${row.id}`}
        rowCount={count}
        pageSize={EVENTS_PAGE_SIZE}
        isLoading={isPending}
        enableSearch={false}
        rowSelection={{ state: selected, onRowSelectionChange: setSelected }}
        commands={[
          ...(canRetry
            ? [
                {
                  label: t("events.actions.retry"),
                  shortcut: "r",
                  action: (rows: DataTableRowSelectionState) =>
                    setToRetry({ filters: { id: Object.keys(rows) } }),
                },
              ]
            : []),
          ...(canDiscard
            ? [
                {
                  label: t("events.actions.discard"),
                  shortcut: "d",
                  action: (rows: DataTableRowSelectionState) =>
                    handleDiscard(Object.keys(rows)),
                },
              ]
            : []),
        ]}
        action={
          canRetry && count
            ? {
                label: hasFilters
                  ? t("events.actions.retryMatching")
                  : t("events.actions.retryAll"),
                onClick: () => setToRetry(selection),
              }
            : undefined
        }
        emptyState={{
          empty: {
            heading: t("events.failed.empty.heading"),
            description: t("events.failed.empty.description"),
          },
          filtered: {
            heading: t("events.failed.filtered.heading"),
            description: t("events.failed.filtered.description"),
          },
        }}
      />
      {toRetry && (
        <RetryEventsPrompt
          selection={toRetry}
          onClose={() => setToRetry(null)}
          onRetried={() => setSelected({})}
        />
      )}
    </>
  )
}
