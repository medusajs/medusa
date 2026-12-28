import type {
  EventBusTypes,
  IEventBusModuleService,
} from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"

/**
 * The failed events to retry. Without filters, all of them are retried.
 */
export type RetryFailedEventsStepInput =
  EventBusTypes.FilterableFailedEventProps

export const retryFailedEventsStepId = "retry-failed-events"
/**
 * This step queues failed events for delivery again. Events with no subscriber
 * left to run stay failed. There is no compensation, as the events may already
 * be delivered.
 *
 * @example
 * const data = retryFailedEventsStep({
 *   id: ["evbus_123"],
 * })
 */
export const retryFailedEventsStep = createStep(
  retryFailedEventsStepId,
  async (filters: RetryFailedEventsStepInput, { container }) => {
    const eventBus = container.resolve<IEventBusModuleService>(
      Modules.EVENT_BUS
    )
    if (!eventBus.retryFailedEvents) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The event bus in use doesn't store failed events"
      )
    }

    return new StepResponse(await eventBus.retryFailedEvents(filters))
  }
)
