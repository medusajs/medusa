import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"

import { LayoutComposer } from "../../../components/layout-composer"
import { useFeatureFlagContext } from "../../../providers/feature-flag-provider"
import { WorkflowExecutionListTable as LegacyWorkflowExecutionListTable } from "../legacy/workflow-execution-list/components/workflow-execution-list-table"
import { WorkflowExecutionListTable as V2WorkflowExecutionListTable } from "./components/workflow-execution-list-table"

export const WorkflowExcecutionList = () => {
  const { isFeatureEnabled, isLoading } = useFeatureFlagContext()

  if (isLoading) {
    return null
  }

  const WorkflowExecutionListTable = isFeatureEnabled("workflow_engine_v2")
    ? V2WorkflowExecutionListTable
    : LegacyWorkflowExecutionListTable

  return (
    <LayoutComposer
      widgetsZonePrefix="workflow.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      hasOutlet={false}
      sections={{
        main: (
          <LayoutComposer.Entry id="WorkflowExecutionListTable">
            <WorkflowExecutionListTable />
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}
