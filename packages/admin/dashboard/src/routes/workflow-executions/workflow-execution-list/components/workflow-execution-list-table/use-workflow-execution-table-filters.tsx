import { HttpTypes } from "@medusajs/types"
import { createDataTableFilterHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useDataTableDateFilters } from "../../../../../components/data-table/helpers/general/use-data-table-date-filters"
import { EXECUTION_STATUS_COLOR, ExecutionStatus } from "../../../common/status"

const filterHelper =
  createDataTableFilterHelper<HttpTypes.AdminWorkflowExecution>()

export const useWorkflowExecutionTableFilters = () => {
  const { t } = useTranslation()
  const dateFilters = useDataTableDateFilters()

  return useMemo(
    () => [
      filterHelper.accessor("status", {
        type: "multiselect",
        label: t("fields.status"),
        options: (Object.keys(EXECUTION_STATUS_COLOR) as ExecutionStatus[]).map(
          (status) => ({
            label: t(`workflowExecutions.status.${status}`),
            value: status,
          })
        ),
      }),
      filterHelper.accessor("workflow_id", {
        type: "string",
        label: t("workflowExecutions.workflowIdLabel"),
      }),
      ...dateFilters.filter((filter) => filter.id === "created_at"),
    ],
    [dateFilters, t]
  )
}
