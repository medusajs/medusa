import {
  QueryKey,
  UseMutationOptions,
  UseQueryOptions,
  useMutation,
  useQuery,
} from "@tanstack/react-query"
import { sdk } from "../../lib/client"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"
import { HttpTypes } from "@medusajs/types"
import { FetchError } from "@medusajs/js-sdk"

const WORKFLOW_EXECUTIONS_QUERY_KEY = "workflow_executions" as const
export const workflowExecutionsQueryKeys = queryKeysFactory(
  WORKFLOW_EXECUTIONS_QUERY_KEY
)

export const useWorkflowExecutions = (
  query?: HttpTypes.AdminGetWorkflowExecutionsParams,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminGetWorkflowExecutionsParams,
      FetchError,
      HttpTypes.AdminWorkflowExecutionListResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.workflowExecution.list(query),
    queryKey: workflowExecutionsQueryKeys.list(query),
    ...options,
  })

  return { ...data, ...rest }
}

export const useWorkflowExecution = (
  id: string,
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminWorkflowExecutionResponse,
      FetchError,
      HttpTypes.AdminWorkflowExecutionResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >,
  query?: HttpTypes.AdminGetWorkflowExecutionDetailsParams
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.workflowExecution.retrieve(id, {}, query),
    queryKey: workflowExecutionsQueryKeys.detail(id, query),
    ...options,
  })

  return { ...data, ...rest }
}

const WORKFLOW_JOBS_QUERY_KEY = "workflow_jobs" as const
export const workflowJobsQueryKeys = queryKeysFactory(WORKFLOW_JOBS_QUERY_KEY)

export const useWorkflowJobs = (
  options?: Omit<
    UseQueryOptions<
      HttpTypes.AdminWorkflowJobListResponse,
      FetchError,
      HttpTypes.AdminWorkflowJobListResponse,
      QueryKey
    >,
    "queryKey" | "queryFn"
  >
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.workflowExecution.listJobs(),
    queryKey: workflowJobsQueryKeys.list(),
    ...options,
  })

  return { ...data, ...rest }
}

/**
 * Whether it worked or not, the call may have changed the execution.
 */
const useExecutionMutation = <TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options?: UseMutationOptions<TData, FetchError, TVariables>
) =>
  useMutation({
    mutationFn,
    ...options,
    onSettled: (...args) => {
      queryClient.invalidateQueries({
        queryKey: workflowExecutionsQueryKeys.all,
      })
      queryClient.invalidateQueries({ queryKey: workflowJobsQueryKeys.all })

      options?.onSettled?.(...args)
    },
  })

export const useRunWorkflow = (
  options?: UseMutationOptions<
    HttpTypes.AdminWorkflowRunResponse,
    FetchError,
    { workflowId: string; transactionId?: string; input?: unknown }
  >
) =>
  useExecutionMutation(
    ({ workflowId, transactionId, input }) =>
      sdk.admin.workflowExecution.run(workflowId, {
        transaction_id: transactionId,
        input,
      }),
    options
  )

type ExecutionRef = { workflowId: string; transactionId: string }

export const useCancelWorkflowExecution = (
  options?: UseMutationOptions<
    HttpTypes.AdminWorkflowRunResponse,
    FetchError,
    ExecutionRef
  >
) =>
  useExecutionMutation(
    ({ workflowId, transactionId }) =>
      sdk.admin.workflowExecution.cancel(workflowId, {
        transaction_id: transactionId,
      }),
    options
  )

export const useRetryWorkflowCompensation = (
  options?: UseMutationOptions<
    HttpTypes.AdminWorkflowRunResponse,
    FetchError,
    ExecutionRef
  >
) =>
  useExecutionMutation(
    ({ workflowId, transactionId }) =>
      sdk.admin.workflowExecution.retryCompensation(workflowId, {
        transaction_id: transactionId,
      }),
    options
  )

type StepResponse = ExecutionRef & { stepId: string; response?: unknown }

export const useSetWorkflowStepSuccess = (
  options?: UseMutationOptions<{ success: boolean }, FetchError, StepResponse>
) =>
  useExecutionMutation(
    ({ workflowId, transactionId, stepId, response }) =>
      sdk.admin.workflowExecution.setStepSuccess(workflowId, {
        transaction_id: transactionId,
        step_id: stepId,
        response,
      }),
    options
  )

export const useSetWorkflowStepFailure = (
  options?: UseMutationOptions<{ success: boolean }, FetchError, StepResponse>
) =>
  useExecutionMutation(
    ({ workflowId, transactionId, stepId, response }) =>
      sdk.admin.workflowExecution.setStepFailure(workflowId, {
        transaction_id: transactionId,
        step_id: stepId,
        response,
      }),
    options
  )
