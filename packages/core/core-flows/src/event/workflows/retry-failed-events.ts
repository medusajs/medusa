import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  retryFailedEventsStep,
  RetryFailedEventsStepInput,
} from "../steps/retry-failed-events"

/**
 * The failed events to retry. Without filters, all of them are retried.
 */
export type RetryFailedEventsWorkflowInput = RetryFailedEventsStepInput

export const retryFailedEventsWorkflowId = "retry-failed-events"
/**
 * This workflow queues failed events for delivery again. Subscribers that
 * already succeeded don't run again. It's used by the
 * Retry Failed Events Admin API Route, and only works with the Postgres Event
 * Module.
 *
 * An event with no subscriber left to run, such as one whose subscriber was
 * removed, stays failed.
 *
 * @example
 * const { result } = await retryFailedEventsWorkflow(container)
 *   .run({
 *     input: {
 *       id: ["evbus_123"],
 *     },
 *   })
 *
 * @summary
 *
 * Retry failed events.
 */
export const retryFailedEventsWorkflow = createWorkflow(
  retryFailedEventsWorkflowId,
  (input: WorkflowData<RetryFailedEventsWorkflowInput>) => {
    return new WorkflowResponse(retryFailedEventsStep(input))
  }
)
