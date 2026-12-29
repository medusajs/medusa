import type { IEventBusModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"

/**
 * The failed events to discard.
 */
export type DiscardFailedEventsStepInput = {
  /**
   * The IDs of the failed events.
   */
  ids: string[]
}

export const discardFailedEventsStepId = "discard-failed-events"
/**
 * This step deletes failed events, which can't be retried afterwards. There is
 * no compensation.
 *
 * @example
 * const data = discardFailedEventsStep({
 *   ids: ["evbus_123"],
 * })
 */
export const discardFailedEventsStep = createStep(
  discardFailedEventsStepId,
  async ({ ids }: DiscardFailedEventsStepInput, { container }) => {
    const eventBus = container.resolve<IEventBusModuleService>(
      Modules.EVENT_BUS
    )
    if (!eventBus.discardFailedEvents) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The event bus in use doesn't store failed events"
      )
    }

    return new StepResponse({ ids: await eventBus.discardFailedEvents(ids) })
  }
)
