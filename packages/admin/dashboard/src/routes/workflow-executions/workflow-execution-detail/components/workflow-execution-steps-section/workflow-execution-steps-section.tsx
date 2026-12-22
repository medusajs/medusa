import { HttpTypes } from "@medusajs/types"
import { Container, Heading } from "@medusajs/ui"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useWorkflowExecutions } from "../../../../../hooks/api/workflow-executions"
import { getNotableStep } from "../../../common/execution"
import { Segmented } from "../../../common/segmented"
import { getExecutionSteps, getStepName } from "../../../utils"
import { StepInspector } from "./step-inspector"
import { StepsGraph } from "./steps-graph"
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
  const [view, setView] = useState<"timeline" | "graph">("timeline")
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

  const props = {
    execution,
    steps,
    selectedId: selected.id,
    onSelect: setPicked,
  }

  return (
    <Container className="divide-y overflow-hidden p-0">
      <div className="flex items-center justify-between px-6 py-3">
        <Heading level="h2">{t("workflowExecutions.steps.title")}</Heading>
        <Segmented
          label={t("workflowExecutions.steps.viewLabel")}
          value={view}
          onChange={setView}
          options={[
            {
              value: "timeline",
              label: t("workflowExecutions.steps.timeline"),
            },
            { value: "graph", label: t("workflowExecutions.steps.graph") },
          ]}
        />
      </div>
      <div className="grid grid-cols-1 divide-y xl:grid-cols-[minmax(0,1fr)_380px] xl:divide-x xl:divide-y-0">
        <div className="min-w-0">
          {view === "timeline" ? (
            <StepsTimeline
              {...props}
              now={now}
              nestedSteps={
                new Set(children?.map((child) => child.parent_step_id))
              }
            />
          ) : (
            <StepsGraph {...props} />
          )}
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
