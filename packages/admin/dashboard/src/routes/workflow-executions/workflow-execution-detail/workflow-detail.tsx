import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { HttpTypes } from "@medusajs/types"
import { useParams } from "react-router-dom"

import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import {
  LayoutComposer,
  detailPageDefaultEntries,
} from "../../../components/layout-composer"
import { useWorkflowExecution } from "../../../hooks/api/workflow-executions"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { EXECUTION_DETAIL_FIELDS } from "../common/execution"
import { isInProgress } from "../common/status"
import { useNow } from "../common/use-now"
import { WorkflowExecutionGeneralSection as LegacyWorkflowExecutionGeneralSection } from "../legacy/workflow-execution-detail/components/workflow-execution-general-section"
import { WorkflowExecutionHistorySection as LegacyWorkflowExecutionHistorySection } from "../legacy/workflow-execution-detail/components/workflow-execution-history-section"
import { WorkflowExecutionPayloadSection as LegacyWorkflowExecutionPayloadSection } from "../legacy/workflow-execution-detail/components/workflow-execution-payload-section"
import { WorkflowExecutionTimelineSection as LegacyWorkflowExecutionTimelineSection } from "../legacy/workflow-execution-detail/components/workflow-execution-timeline-section"
import { WorkflowExecutionGeneralSection } from "./components/workflow-execution-general-section"
import { WorkflowExecutionNoticeSection } from "./components/workflow-execution-notice-section"
import { WorkflowExecutionPayloadSection } from "./components/workflow-execution-payload-section"
import { WorkflowExecutionStepsSection } from "./components/workflow-execution-steps-section"

const REFRESH_MS = 2000

type SectionsProps = {
  execution: HttpTypes.AdminWorkflowExecution
  now: number
}

// Called as functions: the layout composer reads the entries they return.
const getSections = ({ execution, now }: SectionsProps) => (
  <>
    <LayoutComposer.Entry id="WorkflowExecutionGeneralSection">
      <WorkflowExecutionGeneralSection execution={execution} now={now} />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionNoticeSection">
      <WorkflowExecutionNoticeSection execution={execution} />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionTimelineSection">
      <WorkflowExecutionStepsSection
        execution={execution}
        now={now}
        refetchInterval={isInProgress(execution.status) ? REFRESH_MS : false}
      />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionPayloadSection">
      <WorkflowExecutionPayloadSection execution={execution} />
    </LayoutComposer.Entry>
  </>
)

const getLegacySections = ({ execution }: SectionsProps) => (
  <>
    <LayoutComposer.Entry id="WorkflowExecutionGeneralSection">
      <LegacyWorkflowExecutionGeneralSection execution={execution} />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionTimelineSection">
      <LegacyWorkflowExecutionTimelineSection execution={execution} />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionPayloadSection">
      <LegacyWorkflowExecutionPayloadSection execution={execution} />
    </LayoutComposer.Entry>
    <LayoutComposer.Entry id="WorkflowExecutionHistorySection">
      <LegacyWorkflowExecutionHistorySection execution={execution} />
    </LayoutComposer.Entry>
  </>
)

export const ExecutionDetail = () => {
  const { id } = useParams()
  // The legacy workflow engine modules don't have the data the sections show.
  const workflowEngineV2 = useFeatureFlag("workflow_engine_v2")

  const { workflow_execution, isLoading, isError, error } =
    useWorkflowExecution(
      id!,
      {
        // Polled, since only the instance that runs a workflow streams its
        // steps.
        refetchInterval: ({ state }) => {
          return isInProgress(state.data?.workflow_execution?.status)
            ? REFRESH_MS
            : false
        },
      },
      workflowEngineV2 ? { fields: EXECUTION_DETAIL_FIELDS } : undefined
    )

  const now = useNow(isInProgress(workflow_execution?.status))

  // A failed refresh keeps showing the execution that was loaded.
  if (isError && !workflow_execution) {
    throw error
  }

  if (isLoading || !workflow_execution) {
    return <SingleColumnPageSkeleton sections={4} showJSON />
  }

  const sections = workflowEngineV2 ? getSections : getLegacySections

  return (
    <LayoutComposer
      widgetsZonePrefix="workflow.details"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      data={workflow_execution}
      sections={{
        main: (
          <>
            {sections({ execution: workflow_execution, now })}
            {detailPageDefaultEntries(workflow_execution, { metadata: false })}
          </>
        ),
      }}
    />
  )
}
