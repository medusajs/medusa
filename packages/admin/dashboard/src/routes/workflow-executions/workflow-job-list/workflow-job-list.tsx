import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { Navigate } from "react-router-dom"
import { LayoutComposer } from "../../../components/layout-composer"
import { useFeatureFlagContext } from "../../../providers/feature-flag-provider"
import { EXECUTIONS_PATH } from "../common/execution"
import { WorkflowJobListTable } from "./workflow-job-list-table"

export const WorkflowJobList = () => {
  const { isFeatureEnabled, isLoading } = useFeatureFlagContext()

  if (isLoading) {
    return null
  }
  if (!isFeatureEnabled("workflow_engine_v2")) {
    return <Navigate to={EXECUTIONS_PATH} replace />
  }

  return (
    <LayoutComposer
      widgetsZonePrefix="workflow_job.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      hasOutlet={false}
      sections={{
        main: (
          <LayoutComposer.Entry id="WorkflowJobListTable">
            <WorkflowJobListTable />
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}
