import { Clock } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Text, clx, createDataTableColumnHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useDate } from "../../../../../hooks/use-date"
import {
  formatDuration,
  getDisplayStatus,
  getDuration,
  getExecutionName,
  getNotableStep,
  getScheduledFor,
  isCompleted,
  toTime,
} from "../../../common/execution"
import { ExecutionStatusBadge } from "../../../common/execution-status-badge"
import { STATUS_BACKGROUND, STEP_STATUS_COLOR } from "../../../common/status"
import { getExecutionSteps, getStepName } from "../../../utils"

const columnHelper =
  createDataTableColumnHelper<HttpTypes.AdminWorkflowExecution>()

// More bars than this don't fit the column.
const MAX_BARS = 24

export const useWorkflowExecutionTableColumns = (now: number) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()

  return useMemo(
    () => [
      columnHelper.accessor("workflow_id", {
        size: 260,
        maxSize: 260,
        header: t("workflowExecutions.fields.workflow"),
        cell: ({ row }) => {
          const scheduledFor = getScheduledFor(row.original)
          return (
            <div className="flex min-w-0 flex-col py-2">
              <Text
                size="small"
                leading="compact"
                weight="plus"
                className="truncate"
              >
                {getExecutionName(row.original)}
              </Text>
              <span className="text-ui-fg-muted flex items-center gap-x-1">
                {scheduledFor && <Clock className="size-3 shrink-0" />}
                <span className="code-label truncate">
                  {scheduledFor
                    ? t("workflowExecutions.scheduledFor", {
                        date: getFullDate({
                          date: scheduledFor,
                          includeTime: true,
                        }),
                      })
                    : row.original.transaction_id}
                </span>
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor("status", {
        size: 130,
        header: t("fields.status"),
        cell: ({ row }) =>
          row.original.status && (
            <ExecutionStatusBadge status={row.original.status} />
          ),
      }),
      columnHelper.display({
        id: "step",
        size: 260,
        maxSize: 260,
        header: t("workflowExecutions.fields.notableStep"),
        cell: ({ row }) => {
          const step = getNotableStep(row.original)
          if (!step) {
            return "-"
          }
          return (
            <div className="flex min-w-0 flex-col">
              <Text size="small" leading="compact" className="truncate">
                {getStepName(step)}
              </Text>
              <Text
                size="xsmall"
                leading="compact"
                className="text-ui-fg-muted truncate"
              >
                {step.error_message ??
                  t(`workflowExecutions.stepStatus.${getDisplayStatus(step)}`)}
              </Text>
            </div>
          )
        },
      }),
      columnHelper.display({
        id: "progress",
        size: 150,
        header: t("workflowExecutions.progressLabel"),
        cell: ({ row }) => {
          const steps = getExecutionSteps(row.original.execution?.steps)
          const completed = steps.filter(isCompleted)
          return (
            <div className="flex flex-col gap-y-1">
              {steps.length <= MAX_BARS && (
                <div className="flex gap-x-0.5" aria-hidden>
                  {steps.map((step) => {
                    const status = getDisplayStatus(step)
                    return (
                      <span
                        key={step.id}
                        className={clx(
                          "h-3 w-[5px] rounded-xs",
                          status === "pending"
                            ? "bg-ui-border-strong"
                            : STATUS_BACKGROUND[STEP_STATUS_COLOR[status]]
                        )}
                      />
                    )
                  })}
                </div>
              )}
              <Text
                size="xsmall"
                leading="compact"
                className="text-ui-fg-muted"
              >
                {t("workflowExecutions.stepsCompletedLabel", {
                  completed: completed.length,
                  count: steps.length,
                })}
              </Text>
            </div>
          )
        },
      }),
      columnHelper.display({
        id: "duration",
        size: 120,
        header: t("workflowExecutions.fields.duration"),
        cell: ({ row }) =>
          formatDuration(
            getDuration(
              toTime(row.original.created_at),
              toTime(row.original.finished_at),
              now
            )
          ),
      }),
      columnHelper.accessor("created_at", {
        size: 190,
        header: t("workflowExecutions.fields.started"),
        cell: ({ row }) =>
          getFullDate({ date: row.original.created_at, includeTime: true }),
        enableSorting: true,
        sortAscLabel: t("filters.sorting.dateAsc"),
        sortDescLabel: t("filters.sorting.dateDesc"),
      }),
    ],
    [t, getFullDate, now]
  )
}
