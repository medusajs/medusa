import { HttpTypes } from "@medusajs/types"
import {
  Button,
  Container,
  Copy,
  Heading,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { useCancelWorkflowExecution } from "../../../../../hooks/api/workflow-executions"
import { useDate } from "../../../../../hooks/use-date"
import { useWorkflowExecutionPermissions } from "../../../../../hooks/use-resource-permissions"
import { usePermissions } from "../../../../../providers/permissions-provider"
import {
  EXECUTIONS_PATH,
  JOBS_PATH,
  formatDuration,
  getDuration,
  getExecutionName,
  getScheduledFor,
  toTime,
} from "../../../common/execution"
import { ExecutionStatusBadge } from "../../../common/execution-status-badge"
import { CANCELLABLE_STATUSES, isInProgress } from "../../../common/status"
import { useRunWorkflowAction } from "../../../common/use-run-workflow-action"

export const WorkflowExecutionGeneralSection = ({
  execution,
  now,
}: {
  execution: HttpTypes.AdminWorkflowExecution
  now: number
}) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const prompt = usePrompt()
  const { can } = usePermissions()
  const { canUpdate } = useWorkflowExecutionPermissions()
  const { mutateAsync: cancel, isPending: isCancelling } =
    useCancelWorkflowExecution()
  const { run, isPending: isRunning } = useRunWorkflowAction()

  const { status, workflow_id, transaction_id } = execution
  const name = getExecutionName(execution)
  const date = (value: Date | string) =>
    getFullDate({ date: value, includeTime: true })

  const handleCancel = async () => {
    const confirmed = await prompt({
      title: t("workflowExecutions.cancel.title"),
      description: t("workflowExecutions.cancel.description"),
      confirmText: t("workflowExecutions.cancel.action"),
      cancelText: t("workflowExecutions.cancel.keep"),
    })
    if (!confirmed) {
      return
    }
    await cancel(
      { workflowId: workflow_id, transactionId: transaction_id },
      {
        onSuccess: ({ acknowledgement }) => {
          if (acknowledgement.hasFailed) {
            toast.error(t("workflowExecutions.cancel.revertFailed"))
            return
          }
          toast.success(t("workflowExecutions.cancel.success"))
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    ).catch(() => undefined)
  }

  const handleRunAgain = () =>
    run({
      workflowId: workflow_id,
      name,
      description: t("workflowExecutions.run.againDescription"),
      input: execution.context?.data?.payload,
    })

  const canCancel =
    canUpdate && !!status && CANCELLABLE_STATUSES.includes(status)
  const canRunAgain = can("*", "*") && !isInProgress(status)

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
        <div className="flex items-center gap-x-2">
          {canCancel && (
            <Button
              size="small"
              variant="secondary"
              isLoading={isCancelling}
              onClick={handleCancel}
            >
              {t("workflowExecutions.cancel.action")}
            </Button>
          )}
          {canRunAgain && (
            <Button
              size="small"
              variant="secondary"
              isLoading={isRunning}
              onClick={handleRunAgain}
            >
              {t("workflowExecutions.run.again")}
            </Button>
          )}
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
  const link = "text-ui-fg-interactive hover:text-ui-fg-interactive-hover"

  if (execution.parent_run_id) {
    return (
      <Link
        className={link}
        to={`${EXECUTIONS_PATH}/${execution.parent_run_id}`}
      >
        {t("workflowExecutions.startedBy.workflow")}
      </Link>
    )
  }
  if (getScheduledFor(execution)) {
    return (
      <Link className={link} to={JOBS_PATH}>
        {t("workflowExecutions.startedBy.job")}
      </Link>
    )
  }
  return t("workflowExecutions.startedBy.code")
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-y-0.5">
    <dt className="txt-compact-xsmall text-ui-fg-muted">{label}</dt>
    <dd className="txt-compact-small-plus">{children}</dd>
  </div>
)
