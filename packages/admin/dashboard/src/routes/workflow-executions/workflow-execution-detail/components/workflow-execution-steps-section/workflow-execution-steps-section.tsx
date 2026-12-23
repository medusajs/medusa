import { HttpTypes } from "@medusajs/types"
import { Container, Heading } from "@medusajs/ui"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useWorkflowExecutions } from "../../../../../hooks/api/workflow-executions"
import { getNotableStep } from "../../../common/execution"
import { getExecutionSteps, getStepName } from "../../../utils"
import { StepInspector } from "./step-inspector"
import { StepsTimeline } from "./steps-timeline"

export const WorkflowExecutionStepsSection = ({
  execution,
  now,
  refetchInterval,
}: {
  execution: HttpTypes.AdminWorkflowExecution
  now: number
  refetchInterval: number | false
}) => {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<string>()

  // Without steps in the fields, the executions are listed without their data.
  const { workflow_executions: children } = useWorkflowExecutions(
    {
      parent_run_id: execution.id,
      fields: "id,workflow_id,status,parent_step_id",
      limit: 100,
    },
    { refetchInterval }
  )

  const steps = useMemo(
    () => getExecutionSteps(execution.execution?.steps),
    [execution.execution?.steps]
  )
  const selected =
    steps.find((step) => step.id === picked) ??
    getNotableStep(execution) ??
    steps[0]

  if (!selected) {
    return null
  }

  return (
    <Container className="divide-y overflow-hidden p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("workflowExecutions.steps.title")}</Heading>
      </div>
      <div className="grid grid-cols-1 divide-y xl:grid-cols-[minmax(0,1fr)_380px] xl:divide-x xl:divide-y-0">
        <div className="min-w-0">
          <StepsTimeline
            execution={execution}
            steps={steps}
            selectedId={selected.id}
            onSelect={setPicked}
            now={now}
            nestedSteps={
              new Set(children?.map((child) => child.parent_step_id))
            }
          />
        </div>
        <StepInspector
          execution={execution}
          step={selected}
          now={now}
          nested={(children ?? []).filter(
            (child) => child.parent_step_id === getStepName(selected)
          )}
        />
      </div>
    </Container>
  )
}
