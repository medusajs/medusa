import { PlaySolid } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Container, Text, createDataTableColumnHelper } from "@medusajs/ui"
import { ReactNode, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { ActionMenu } from "../../../components/common/action-menu"
import { DataTable } from "../../../components/data-table"
import { useWorkflowJobs } from "../../../hooks/api/workflow-executions"
import { useDate } from "../../../hooks/use-date"
import { useQueryParams } from "../../../hooks/use-query-params"
import { usePermissions } from "../../../providers/permissions-provider"
import { EXECUTIONS_PATH, getJobName } from "../common/execution"
import { ExecutionStatusBadge } from "../common/execution-status-badge"
import { useRunWorkflowAction } from "../common/use-run-workflow-action"
import { WorkflowListHeader } from "../common/workflow-list-header"
import { formatSchedule } from "./format-schedule"

const REFRESH_MS = 10_000

const columnHelper = createDataTableColumnHelper<HttpTypes.AdminWorkflowJob>()

const TwoLines = ({
  primary,
  secondary,
}: {
  primary: ReactNode
  secondary?: ReactNode
}) => (
  <div className="flex min-w-0 flex-col items-start gap-y-0.5 py-2">
    <Text as="div" size="small" leading="compact" className="truncate">
      {primary}
    </Text>
    {secondary && (
      <Text
        as="div"
        size="xsmall"
        leading="compact"
        className="text-ui-fg-muted truncate"
      >
        {secondary}
      </Text>
    )}
  </div>
)

export const WorkflowJobListTable = () => {
  const { t } = useTranslation()
  const { workflow_jobs, isPending, isError, error } = useWorkflowJobs({
    refetchInterval: REFRESH_MS,
  })
  const columns = useColumns()
  const { q } = useQueryParams(["q"])
  const jobs = workflow_jobs?.filter(({ workflow_id }) =>
    getJobName(workflow_id)
      .toLowerCase()
      .includes((q ?? "").toLowerCase())
  )

  if (isError && !workflow_jobs) {
    throw error
  }

  return (
    <Container className="divide-y p-0">
      <WorkflowListHeader subtitle={t("workflowExecutions.jobs.subtitle")} />
      <DataTable
        data={jobs}
        columns={columns}
        getRowId={(row) => row.workflow_id}
        rowCount={jobs?.length}
        isLoading={isPending}
        enablePagination={false}
        emptyState={{
          empty: {
            heading: t("workflowExecutions.jobs.empty.heading"),
            description: t("workflowExecutions.jobs.empty.description"),
          },
          filtered: {
            heading: t("workflowExecutions.list.filtered.heading"),
            description: t("workflowExecutions.jobs.empty.filtered"),
          },
        }}
      />
    </Container>
  )
}

const useColumns = () => {
  const { t } = useTranslation()
  const { getFullDate, getRelativeDate } = useDate()
  const { can } = usePermissions()
  const { run, isPending } = useRunWorkflowAction()
  const canRun = can("*", "*")

  return useMemo(() => {
    const date = (value: Date | string) =>
      getFullDate({ date: value, includeTime: true })

    return [
      columnHelper.accessor("workflow_id", {
        size: 240,
        header: t("workflowExecutions.jobs.fields.job"),
        cell: ({ getValue }) => (
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className="truncate"
          >
            {getJobName(getValue())}
          </Text>
        ),
      }),
      columnHelper.accessor("cron", {
        size: 190,
        header: t("workflowExecutions.jobs.fields.schedule"),
        cell: ({ row }) => {
          const { cron } = row.original
          const expression = cron && <span className="code-label">{cron}</span>
          const description = formatSchedule(t, row.original)
          return description ? (
            <TwoLines primary={description} secondary={expression} />
          ) : (
            expression
          )
        },
      }),
      columnHelper.accessor("next_run_at", {
        size: 190,
        header: t("workflowExecutions.jobs.fields.nextRun"),
        cell: ({ getValue }) => {
          const value = getValue()
          return value ? (
            <TwoLines
              primary={getRelativeDate(value)}
              secondary={date(value)}
            />
          ) : (
            "-"
          )
        },
      }),
      columnHelper.accessor("last_run_at", {
        size: 190,
        header: t("workflowExecutions.jobs.fields.lastRun"),
        cell: ({ row }) => {
          const { last_run_at, last_execution } = row.original
          if (!last_run_at) {
            return "-"
          }
          return last_execution?.status ? (
            <TwoLines
              primary={
                <Link
                  to={`${EXECUTIONS_PATH}/${last_execution.id}`}
                  className="focus-visible:shadow-borders-focus block rounded-md outline-none"
                >
                  <ExecutionStatusBadge status={last_execution.status} />
                </Link>
              }
              secondary={date(last_run_at)}
            />
          ) : (
            date(last_run_at)
          )
        },
      }),
      columnHelper.accessor("concurrency", {
        size: 140,
        header: t("workflowExecutions.jobs.fields.overlap"),
        cell: ({ getValue }) =>
          t(`workflowExecutions.jobs.overlap.${getValue()}`),
      }),
      columnHelper.accessor("remaining_executions", {
        size: 110,
        header: t("workflowExecutions.jobs.fields.runsLeft"),
        cell: ({ row }) => {
          const { remaining_executions, number_of_executions } = row.original
          return remaining_executions === null
            ? t("workflowExecutions.jobs.unlimited")
            : t("workflowExecutions.jobs.runsLeft", {
                remaining: remaining_executions,
                total: number_of_executions,
              })
        },
      }),
      ...(canRun
        ? [
            columnHelper.display({
              id: "action",
              cell: ({ row }) => {
                const { workflow_id } = row.original
                return (
                  <ActionMenu
                    groups={[
                      {
                        actions: [
                          {
                            icon: <PlaySolid />,
                            label: t("workflowExecutions.jobs.runNow"),
                            disabled: isPending,
                            onClick: () =>
                              run({
                                workflowId: workflow_id,
                                name: getJobName(workflow_id),
                                description: t(
                                  "workflowExecutions.jobs.runNowDescription"
                                ),
                                input: {
                                  scheduledFor: new Date().toISOString(),
                                },
                              }),
                          },
                        ],
                      },
                    ]}
                  />
                )
              },
            }),
          ]
        : []),
    ]
  }, [t, getFullDate, getRelativeDate, canRun, run, isPending])
}
