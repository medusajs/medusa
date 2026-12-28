import { HttpTypes } from "@medusajs/types"
import { UIMatch } from "react-router-dom"

import { getExecutionName } from "../common/execution"

type WorkflowExecutionDetailBreadcrumbProps =
  UIMatch<HttpTypes.AdminWorkflowExecutionResponse>

export const WorkflowExecutionDetailBreadcrumb = (
  props: WorkflowExecutionDetailBreadcrumbProps
) => {
  return <span>{getTitle(props.loaderData?.workflow_execution)}</span>
}

const getTitle = (execution?: HttpTypes.AdminWorkflowExecution) => {
  // Only the executions of the v2 engine have a status.
  return execution?.status
    ? getExecutionName(execution)
    : execution?.id.replace("wf_exec_", "")
}

export const seo = (
  match: UIMatch<HttpTypes.AdminWorkflowExecutionResponse>
) => ({
  title: getTitle(match.loaderData?.workflow_execution),
})
