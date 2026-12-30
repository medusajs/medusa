import { TransactionHandlerType } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import {
  createFindParams,
  createOperatorMap,
  createSelectParams,
} from "../../utils/validators"

export type AdminGetWorkflowExecutionDetailsParamsType = z.infer<
  typeof AdminGetWorkflowExecutionDetailsParams
>

export const AdminGetWorkflowExecutionDetailsParams = createSelectParams()

const executionStatus = z.enum([
  "pending",
  "running",
  "waiting",
  "compensating",
  "succeeded",
  "compensated",
  "cancelled",
  "failed",
])

export type AdminGetWorkflowExecutionsParamsType = z.infer<
  typeof AdminGetWorkflowExecutionsParams
>
export const AdminGetWorkflowExecutionsParams = createFindParams({
  offset: 0,
  limit: 100,
}).merge(
  z.object({
    q: z.string().optional(),
    transaction_id: z.union([z.string(), z.array(z.string())]).optional(),
    workflow_id: z.union([z.string(), z.array(z.string())]).optional(),
    state: z.union([z.string(), z.array(z.string())]).optional(),
    status: z.union([executionStatus, z.array(executionStatus)]).optional(),
    parent_run_id: z.string().optional(),
    created_at: createOperatorMap().optional(),
  })
)

export type AdminCreateWorkflowsRunType = z.infer<
  typeof AdminCreateWorkflowsRun
>
export const AdminCreateWorkflowsRun = z.object({
  input: z.any().optional(),
  transaction_id: z.string().optional(),
})

export type AdminCancelWorkflowExecutionType = z.infer<
  typeof AdminCancelWorkflowExecution
>
export const AdminCancelWorkflowExecution = z.object({
  transaction_id: z.string(),
})

export type AdminRetryWorkflowCompensationType = z.infer<
  typeof AdminRetryWorkflowCompensation
>
export const AdminRetryWorkflowCompensation = z.object({
  transaction_id: z.string(),
})

export type AdminCreateWorkflowsAsyncResponseType = z.infer<
  typeof AdminCreateWorkflowsAsyncResponse
>
export const AdminCreateWorkflowsAsyncResponse = z.object({
  transaction_id: z.string(),
  step_id: z.string(),
  response: z.any().optional(),
  compensate_input: z.any().optional(),
  action: z
    .preprocess(
      (val: any) => (val + "").toLowerCase(),
      z.nativeEnum(TransactionHandlerType).optional()
    )
    .optional(),
})
