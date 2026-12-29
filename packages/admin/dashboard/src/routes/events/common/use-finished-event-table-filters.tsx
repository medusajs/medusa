import { HttpTypes } from "@medusajs/types"
import { createDataTableFilterHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useDataTableDateFilters } from "../../../components/data-table/helpers/general/use-data-table-date-filters"
import { useEventSubscribers } from "../../../hooks/api/events"
import { getEventNames } from "./get-event-names"

const filterHelper = createDataTableFilterHelper<
  HttpTypes.AdminFailedEvent & { subscriber_id: string }
>()

/**
 * The filters of failed or delivered events. `names` adds to the events that
 * registered subscribers listen to.
 */
export const useFinishedEventTableFilters = (
  date: { id: "failed_at" | "delivered_at"; label: string },
  names?: string[]
) => {
  const { t } = useTranslation()
  const dateFilters = useDataTableDateFilters()
  const { subscribers } = useEventSubscribers()
  const { id: dateId, label: dateLabel } = date

  return useMemo(() => {
    // Reuse the shared date filter's presets and custom range.
    const createdAtFilter = dateFilters.find(
      (filter) => filter.id === "created_at"
    )!

    return [
      filterHelper.accessor("name", {
        type: "multiselect",
        searchable: true,
        label: t("events.fields.event"),
        options: getEventNames(subscribers, names).map((name) => ({
          label: name,
          value: name,
        })),
      }),
      filterHelper.accessor("subscriber_id", {
        type: "multiselect",
        searchable: true,
        label: t("events.fields.subscriber"),
        options: (subscribers ?? [])
          .filter(({ id, in_process }) => id !== null && !in_process)
          .map(({ id }) => ({ label: id!, value: id! })),
      }),
      { ...createdAtFilter, id: dateId, label: dateLabel },
    ]
  }, [dateFilters, subscribers, names, dateId, dateLabel, t])
}
