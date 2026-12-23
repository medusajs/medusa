import { Container } from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router-dom"
import { DataTable } from "../../../../../components/data-table"
import { useWorkflowExecutions } from "../../../../../hooks/api/workflow-executions"
import { EXECUTIONS_PATH } from "../../../common/execution"
import { Segmented } from "../../../common/segmented"
import { isInProgress } from "../../../common/status"
import { useNow } from "../../../common/use-now"
import { WorkflowListHeader } from "../../../common/workflow-list-header"
import { useWorkflowExecutionTableColumns } from "./use-workflow-execution-table-columns"
import { useWorkflowExecutionTableFilters } from "./use-workflow-execution-table-filters"
import {
  EXECUTION_VIEWS,
  ExecutionView,
  PAGE_SIZE,
  useWorkflowExecutionTableQuery,
} from "./use-workflow-execution-table-query"

const REFRESH_MS = 5000

export const WorkflowExecutionListTable = () => {
  const { t } = useTranslation()
  const [, setSearchParams] = useSearchParams()
  const { searchParams, view } = useWorkflowExecutionTableQuery()

  const { workflow_executions, count, isPending, isError, error } =
    useWorkflowExecutions(searchParams, {
      placeholderData: keepPreviousData,
      refetchInterval: REFRESH_MS,
    })

  const now = useNow(
    !!workflow_executions?.some(({ status }) => isInProgress(status))
  )
  const columns = useWorkflowExecutionTableColumns(now)
  const filters = useWorkflowExecutionTableFilters()

  // A failed refresh keeps showing the executions that were loaded.
  if (isError && !workflow_executions) {
    throw error
  }

  const changeView = (next: ExecutionView) =>
    setSearchParams((prev) => {
      prev.delete("offset")
      prev.delete("status")
      if (next === "all") {
        prev.delete("view")
      } else {
        prev.set("view", next)
      }
      return prev
    })

  return (
    <Container className="divide-y p-0">
      <WorkflowListHeader subtitle={t("workflowExecutions.subtitle")} />
      <DataTable
        data={workflow_executions}
        columns={columns}
        filters={filters}
        getRowId={(row) => row.id}
        rowHref={(row) => `${EXECUTIONS_PATH}/${row.id}`}
        rowCount={count}
        pageSize={PAGE_SIZE}
        filterBarContent={
          <Segmented
            label={t("workflowExecutions.views.label")}
            value={view}
            onChange={changeView}
            options={EXECUTION_VIEWS.map((value) => ({
              value,
              label: t(`workflowExecutions.views.${value}`),
            }))}
          />
        }
        isLoading={isPending}
        emptyState={{
          empty: {
            heading: t(
              view === "all"
                ? "workflowExecutions.list.empty.heading"
                : "workflowExecutions.list.filtered.heading"
            ),
            description: t(
              view === "all"
                ? "workflowExecutions.list.empty.description"
                : "workflowExecutions.list.filtered.description"
            ),
          },
          filtered: {
            heading: t("workflowExecutions.list.filtered.heading"),
            description: t("workflowExecutions.list.filtered.description"),
          },
        }}
      />
    </Container>
  )
}
