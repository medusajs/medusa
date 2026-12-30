import { toast, usePrompt } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { useRunWorkflow } from "../../../hooks/api/workflow-executions"
import { sdk } from "../../../lib/client"
import { EXECUTIONS_PATH } from "./execution"

const WAIT_MS = 1500

/**
 * Asks for confirmation, runs a workflow, and opens its execution.
 */
export const useRunWorkflowAction = () => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const navigate = useNavigate()
  const { mutateAsync } = useRunWorkflow()
  const [isPending, setIsPending] = useState(false)

  const run = async ({
    workflowId,
    name,
    description,
    input,
  }: {
    workflowId: string
    name: string
    description: string
    input?: unknown
  }) => {
    const confirmed = await prompt({
      variant: "confirmation",
      title: t("workflowExecutions.run.title", { name }),
      description,
      confirmText: t("workflowExecutions.run.confirm"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) {
      return
    }

    setIsPending(true)
    const transactionId = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

    // The request only ends when the workflow does, which can take hours, and
    // fails if the workflow fails. Its execution tells more than either.
    const error = await Promise.race([
      mutateAsync({ workflowId, transactionId, input }).then(
        () => undefined,
        (e: Error) => e
      ),
      new Promise<undefined>((resolve) => setTimeout(resolve, WAIT_MS)),
    ])
    const { workflow_executions } = await sdk.admin.workflowExecution
      .list({
        workflow_id: workflowId,
        transaction_id: transactionId,
        fields: "id",
        limit: 1,
      })
      .catch(() => ({ workflow_executions: [] }))
    setIsPending(false)

    const execution = workflow_executions[0]
    if (!error) {
      toast.success(t("workflowExecutions.run.success", { name }))
    } else {
      toast.error(
        execution ? t("workflowExecutions.run.failed", { name }) : error.message
      )
    }
    if (execution) {
      navigate(`${EXECUTIONS_PATH}/${execution.id}`)
    }
  }

  return { run, isPending }
}
