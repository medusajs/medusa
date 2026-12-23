import { HttpTypes } from "@medusajs/types"
import { Container, Copy, Heading } from "@medusajs/ui"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { useDate } from "../../../../../hooks/use-date"
import {
  EXECUTIONS_PATH,
  formatDuration,
  getDuration,
  getExecutionName,
  getScheduledFor,
  toTime,
} from "../../../common/execution"
import { ExecutionStatusBadge } from "../../../common/execution-status-badge"
import { isInProgress } from "../../../common/status"

export const WorkflowExecutionGeneralSection = ({
  execution,
  now,
}: {
  execution: HttpTypes.AdminWorkflowExecution
  now: number
}) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()

  const { status, transaction_id } = execution
  const name = getExecutionName(execution)
  const date = (value: Date | string) =>
    getFullDate({ date: value, includeTime: true })

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Heading className="break-all">{name}</Heading>
            {status && <ExecutionStatusBadge status={status} />}
          </div>
          <div className="text-ui-fg-muted flex items-center gap-x-1">
            <span className="code-label break-all">{transaction_id}</span>
            <Copy content={transaction_id} className="text-ui-fg-muted" />
          </div>
        </div>
      </div>
      <dl className="flex flex-wrap justify-between gap-x-8 gap-y-4 px-6 py-4">
        <Fact label={t("workflowExecutions.fields.runId")}>
          <span className="code-label break-all">{execution.id}</span>
        </Fact>
        <Fact label={t("workflowExecutions.fields.started")}>
          {date(execution.created_at)}
        </Fact>
        <Fact label={t("workflowExecutions.fields.duration")}>
          {formatDuration(
            getDuration(
              toTime(execution.created_at),
              toTime(execution.finished_at),
              now
            )
          )}
        </Fact>
        <Fact label={t("workflowExecutions.fields.startedBy")}>
          <StartedBy execution={execution} />
        </Fact>
        <Fact label={t("workflowExecutions.fields.keptUntil")}>
          {execution.retain_until
            ? date(execution.retain_until)
            : isInProgress(status)
              ? t("workflowExecutions.notFinished")
              : t("workflowExecutions.noExpiry")}
        </Fact>
      </dl>
    </Container>
  )
}

const StartedBy = ({
  execution,
}: {
  execution: HttpTypes.AdminWorkflowExecution
}) => {
  const { t } = useTranslation()

  if (execution.parent_run_id) {
    return (
      <Link
        className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
        to={`${EXECUTIONS_PATH}/${execution.parent_run_id}`}
      >
        {t("workflowExecutions.startedBy.workflow")}
      </Link>
    )
  }
  if (getScheduledFor(execution)) {
    return t("workflowExecutions.startedBy.job")
  }
  return t("workflowExecutions.startedBy.code")
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-y-0.5">
    <dt className="txt-compact-xsmall text-ui-fg-muted">{label}</dt>
    <dd className="txt-compact-small-plus">{children}</dd>
  </div>
)
