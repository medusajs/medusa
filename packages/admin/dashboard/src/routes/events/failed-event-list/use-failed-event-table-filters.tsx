import { useTranslation } from "react-i18next"

import { useEventSummary } from "../../../hooks/api/events"
import { useFinishedEventTableFilters } from "../common/use-finished-event-table-filters"

export const useFailedEventTableFilters = () => {
  const { t } = useTranslation()
  const { summary } = useEventSummary()

  return useFinishedEventTableFilters(
    { id: "failed_at", label: t("events.fields.failedAt") },
    // Those of removed subscribers can only be found by the failed events.
    summary?.failed_event_names
  )
}
