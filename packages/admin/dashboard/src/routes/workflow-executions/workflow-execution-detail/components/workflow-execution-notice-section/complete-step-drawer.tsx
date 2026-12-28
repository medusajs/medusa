import { HttpTypes } from "@medusajs/types"
import {
  Button,
  Drawer,
  Heading,
  Hint,
  Label,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui"
import { FormEvent, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSetWorkflowStepSuccess } from "../../../../../hooks/api/workflow-executions"

export const CompleteStepDrawer = ({
  execution,
  stepName,
  onClose,
}: {
  execution: HttpTypes.AdminWorkflowExecution
  stepName: string
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const [output, setOutput] = useState("")
  const [isInvalid, setIsInvalid] = useState(false)
  const { mutate, isPending } = useSetWorkflowStepSuccess()

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()

    let response: unknown
    if (output.trim()) {
      try {
        response = JSON.parse(output)
      } catch {
        setIsInvalid(true)
        return
      }
    }

    mutate(
      {
        workflowId: execution.workflow_id,
        transactionId: execution.transaction_id,
        stepId: stepName,
        response,
      },
      {
        onSuccess: () => {
          toast.success(t("workflowExecutions.completeStep.success"))
          onClose()
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    )
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Content>
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col">
          <Drawer.Header translations={{ close: t("actions.close") }}>
            <Drawer.Title asChild>
              <Heading>{t("workflowExecutions.completeStep.action")}</Heading>
            </Drawer.Title>
            <Text size="small" className="text-ui-fg-subtle break-all">
              {stepName}
            </Text>
          </Drawer.Header>
          <Drawer.Body className="flex flex-1 flex-col gap-y-5">
            <Drawer.Description className="text-ui-fg-subtle txt-small">
              {t("workflowExecutions.completeStep.description")}
            </Drawer.Description>
            <div className="flex flex-col gap-y-1.5">
              <Label htmlFor="step-output" size="small" weight="plus">
                {t("workflowExecutions.completeStep.outputLabel")}{" "}
                <span className="text-ui-fg-muted font-normal">
                  ({t("fields.optional")})
                </span>
              </Label>
              <Textarea
                id="step-output"
                rows={8}
                dir="ltr"
                className="font-mono"
                value={output}
                aria-invalid={isInvalid}
                aria-describedby="step-output-hint"
                onChange={(event) => {
                  setOutput(event.target.value)
                  setIsInvalid(false)
                }}
              />
              <Hint
                id="step-output-hint"
                variant={isInvalid ? "error" : "info"}
              >
                {isInvalid
                  ? t("workflowExecutions.completeStep.invalidJson")
                  : t("workflowExecutions.completeStep.outputHint")}
              </Hint>
            </div>
          </Drawer.Body>
          <Drawer.Footer>
            <Drawer.Close asChild>
              <Button size="small" variant="secondary" type="button">
                {t("actions.cancel")}
              </Button>
            </Drawer.Close>
            <Button size="small" type="submit" isLoading={isPending}>
              {t("workflowExecutions.completeStep.action")}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  )
}
