import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  discardFailedEventsStep,
  DiscardFailedEventsStepInput,
} from "../steps/discard-failed-events"

/**
 * The failed events to discard.
 */
export type DiscardFailedEventsWorkflowInput = DiscardFailedEventsStepInput

export const discardFailedEventsWorkflowId = "discard-failed-events"
/**
 * This workflow deletes failed events, which can't be retried afterwards. It's
 * used by the Discard Failed Events Admin API Route, and only works with the
 * Postgres Event Module.
 *
 * @example
 * const { result } = await discardFailedEventsWorkflow(container)
 *   .run({
 *     input: {
 *       ids: ["evbus_123"],
 *     },
 *   })
 *
 * @summary
 *
 * Discard failed events.
 */
export const discardFailedEventsWorkflow = createWorkflow(
  discardFailedEventsWorkflowId,
  (input: WorkflowData<DiscardFailedEventsWorkflowInput>) => {
    return new WorkflowResponse(discardFailedEventsStep(input))
  }
)
