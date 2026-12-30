import {
  ArrowPath,
  Clock,
  ExclamationCircleSolid,
  XCircleSolid,
} from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Button, Container, Text, toast, usePrompt } from "@medusajs/ui"
import { ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  useRetryWorkflowCompensation,
  useSetWorkflowStepFailure,
} from "../../../../../hooks/api/workflow-executions"
import { useDate } from "../../../../../hooks/use-date"
import { useWorkflowExecutionPermissions } from "../../../../../hooks/use-resource-permissions"
import {
  getNotableStep,
  getStepDeadline,
  getStepError,
} from "../../../common/execution"
import { getExecutionSteps, getStepName } from "../../../utils"
import { CompleteStepDrawer } from "./complete-step-drawer"

type Execution = HttpTypes.AdminWorkflowExecution
type Step = HttpTypes.AdminWorkflowExecutionStep

/**
 * What stopped the execution or holds it up, and what can be done about it.
 */
export const WorkflowExecutionNoticeSection = ({
  execution,
}: {
  execution: Execution
}) => {
  const { t } = useTranslation()
  const step = getNotableStep(execution)

  switch (execution.status) {
    case "failed":
      return <RevertFailedNotice execution={execution} />
    case "waiting":
      if (step?.status === "waiting") {
        return <WaitingNotice execution={execution} step={step} />
      }
      return step?.status === "retry_scheduled" ? (
        <Notice
          icon={<ArrowPath className="text-ui-tag-orange-icon" />}
          title={t("workflowExecutions.notice.retryingTitle", {
            step: getStepName(step),
          })}
        >
          {t("workflowExecutions.notice.retryingBody", {
            attempt: step.attempts,
            message: step.error_message,
          })}
        </Notice>
      ) : null
    case "compensating":
    case "compensated": {
      if (!step?.error_message) {
        return null
      }
      return (
        <Notice
          icon={<ExclamationCircleSolid className="text-ui-tag-orange-icon" />}
          title={t(
            step.status === "timed_out"
              ? "workflowExecutions.notice.timedOutTitle"
              : "workflowExecutions.notice.failedTitle",
            { step: getStepName(step) }
          )}
        >
          {step.error_message}
        </Notice>
      )
    }
    default:
      return null
  }
}

const RevertFailedNotice = ({ execution }: { execution: Execution }) => {
  const { t } = useTranslation()
  const { canUpdate } = useWorkflowExecutionPermissions()
  const { mutate, isPending } = useRetryWorkflowCompensation()

  const steps = getExecutionSteps(execution.execution?.steps).filter(
    ({ status }) => status === "compensation_failed"
  )
  const icon = <XCircleSolid className="text-ui-tag-red-icon" />

  // The run's steps don't match its workflow, so it can't be reverted.
  if (!steps.length) {
    const error = execution.context?.errors?.at(-1)?.error as
      { message?: string } | undefined
    return (
      <Notice icon={icon} title={t("workflowExecutions.notice.failedBody")}>
        {error?.message}
      </Notice>
    )
  }

  const handleRetry = () =>
    mutate(
      {
        workflowId: execution.workflow_id,
        transactionId: execution.transaction_id,
      },
      {
        onSuccess: ({ acknowledgement }) => {
          if (acknowledgement.hasFailed) {
            toast.error(t("workflowExecutions.notice.retryRevertFailed"))
            return
          }
          toast.success(t("workflowExecutions.notice.retryRevertSuccess"))
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    )

  return (
    <Notice
      icon={icon}
      title={t("workflowExecutions.notice.revertFailedTitle", {
        count: steps.length,
      })}
      actions={
        canUpdate && (
          <Button size="small" isLoading={isPending} onClick={handleRetry}>
            {t("workflowExecutions.notice.retryRevert")}
          </Button>
        )
      }
    >
      {t("workflowExecutions.notice.revertFailedBody", {
        step: getStepName(steps[0]),
        message:
          getStepError(execution, steps[0], "compensate")?.message ?? "-",
      })}
    </Notice>
  )
}

const WaitingNotice = ({
  execution,
  step,
}: {
  execution: Execution
  step: Step
}) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const prompt = usePrompt()
  const { canUpdate } = useWorkflowExecutionPermissions()
  const { mutate: fail, isPending } = useSetWorkflowStepFailure()
  const [isCompleting, setIsCompleting] = useState(false)

  const name = getStepName(step)
  const deadline = getStepDeadline(step)

  const handleFail = async () => {
    const confirmed = await prompt({
      title: t("workflowExecutions.failStep.title", { step: name }),
      description: t("workflowExecutions.failStep.description"),
      confirmText: t("workflowExecutions.failStep.action"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) {
      return
    }
    fail(
      {
        workflowId: execution.workflow_id,
        transactionId: execution.transaction_id,
        stepId: name,
        response: t("workflowExecutions.failStep.reason"),
      },
      {
        onSuccess: () => {
          toast.success(t("workflowExecutions.failStep.success"))
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    )
  }

  return (
    <>
      <Notice
        icon={<Clock className="text-ui-tag-purple-icon" />}
        title={t("workflowExecutions.notice.waitingTitle", { step: name })}
        actions={
          canUpdate && (
            <>
              <Button
                size="small"
                variant="secondary"
                isLoading={isPending}
                onClick={handleFail}
              >
                {t("workflowExecutions.failStep.action")}
              </Button>
              <Button size="small" onClick={() => setIsCompleting(true)}>
                {t("workflowExecutions.completeStep.action")}
              </Button>
            </>
          )
        }
      >
        {t("workflowExecutions.notice.waitingBody")}
        {deadline && (
          <>
            {" "}
            {t("workflowExecutions.notice.waitingDeadline", {
              date: getFullDate({
                date: new Date(deadline),
                includeTime: true,
              }),
            })}
          </>
        )}
      </Notice>
      {isCompleting && (
        <CompleteStepDrawer
          execution={execution}
          stepName={name}
          onClose={() => setIsCompleting(false)}
        />
      )}
    </>
  )
}

const Notice = ({
  icon,
  title,
  actions,
  children,
}: {
  icon: ReactNode
  title: string
  actions?: ReactNode
  children?: ReactNode
}) => (
  <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
    <div className="flex min-w-0 flex-1 basis-96 gap-x-2.5">
      <span className="pt-0.5">{icon}</span>
      <div className="flex min-w-0 flex-col gap-y-0.5">
        <Text size="small" weight="plus" className="break-words">
          {title}
        </Text>
        {children && (
          <Text size="small" className="text-ui-fg-subtle break-words">
            {children}
          </Text>
        )}
      </div>
    </div>
    {actions && <div className="flex items-center gap-x-2">{actions}</div>}
  </Container>
)
