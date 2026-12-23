import { HttpTypes } from "@medusajs/types"
import { useQueryParams } from "../../../../../hooks/use-query-params"
import { EXECUTION_LIST_FIELDS } from "../../../common/execution"
import {
  ExecutionStatus,
  FINISHED_STATUSES,
  IN_PROGRESS_STATUSES,
} from "../../../common/status"

export const PAGE_SIZE = 20

export const EXECUTION_VIEWS = [
  "all",
  "in_progress",
  "needs_attention",
  "finished",
] as const
export type ExecutionView = (typeof EXECUTION_VIEWS)[number]

export const VIEW_STATUSES: Record<ExecutionView, ExecutionStatus[]> = {
  all: [],
  in_progress: IN_PROGRESS_STATUSES,
  needs_attention: ["failed"],
  finished: FINISHED_STATUSES,
}

const parse = (value?: string) => {
  return value ? JSON.parse(value) : undefined
}

export const useWorkflowExecutionTableQuery = () => {
  const raw = useQueryParams([
    "q",
    "offset",
    "order",
    "view",
    "status",
    "workflow_id",
    "created_at",
  ])
  const view = EXECUTION_VIEWS.find((v) => v === raw.view) ?? "all"
  const picked: ExecutionStatus[] = parse(raw.status) ?? []
  const status = picked.length ? picked : VIEW_STATUSES[view]

  const searchParams: HttpTypes.AdminGetWorkflowExecutionsParams = {
    fields: EXECUTION_LIST_FIELDS,
    limit: PAGE_SIZE,
    offset: raw.offset ? Number(raw.offset) : 0,
    order: raw.order ?? "-created_at",
    q: raw.q,
    workflow_id: parse(raw.workflow_id),
    created_at: parse(raw.created_at),
    status: status.length ? status : undefined,
  }

  return { searchParams, view }
}
