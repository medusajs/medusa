import { useParams } from "react-router-dom"

import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import { LayoutComposer, detailPageDefaultEntries } from "../../../components/layout-composer"
import { useWorkflowExecution } from "../../../hooks/api/workflow-executions"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { WorkflowExecutionHistorySection as LegacyWorkflowExecutionHistorySection } from "../legacy/workflow-execution-detail/components/workflow-execution-history-section"
import { WorkflowExecutionTimelineSection as LegacyWorkflowExecutionTimelineSection } from "../legacy/workflow-execution-detail/components/workflow-execution-timeline-section"
import { WorkflowExecutionGeneralSection } from "./components/workflow-execution-general-section"
import { WorkflowExecutionHistorySection as V2WorkflowExecutionHistorySection } from "./components/workflow-execution-history-section"
import { WorkflowExecutionPayloadSection } from "./components/workflow-execution-payload-section"
import { WorkflowExecutionTimelineSection as V2WorkflowExecutionTimelineSection } from "./components/workflow-execution-timeline-section"

export const ExecutionDetail = () => {
  const { id } = useParams()
  // The legacy workflow engine modules store each step's history differently.
  const workflowEngineV2 = useFeatureFlag("workflow_engine_v2")
  const WorkflowExecutionTimelineSection = workflowEngineV2
    ? V2WorkflowExecutionTimelineSection
    : LegacyWorkflowExecutionTimelineSection
  const WorkflowExecutionHistorySection = workflowEngineV2
    ? V2WorkflowExecutionHistorySection
    : LegacyWorkflowExecutionHistorySection

  const { workflow_execution, isLoading, isError, error } =
    useWorkflowExecution(id!)

  if (isLoading || !workflow_execution) {
    return <SingleColumnPageSkeleton sections={4} showJSON />
  }

  if (isError) {
    throw error
  }

  return (
    <LayoutComposer
      widgetsZonePrefix="workflow.details"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      data={workflow_execution}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="WorkflowExecutionGeneralSection">
              <WorkflowExecutionGeneralSection execution={workflow_execution} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="WorkflowExecutionTimelineSection">
              <WorkflowExecutionTimelineSection execution={workflow_execution} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="WorkflowExecutionPayloadSection">
              <WorkflowExecutionPayloadSection execution={workflow_execution} />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="WorkflowExecutionHistorySection">
              <WorkflowExecutionHistorySection execution={workflow_execution} />
            </LayoutComposer.Entry>
            {detailPageDefaultEntries(workflow_execution, { metadata: false })}
          </>
        ),
      }}
    />
  )
}
