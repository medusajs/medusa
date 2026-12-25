import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  getEventSubscriberRuns,
  hideStacks,
  maskEventData,
  resolveStoredEvents,
} from "../../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminDeliveredEventResponse>
) => {
  const eventBus = resolveStoredEvents(req.scope)
  const {
    data,
    metadata: _metadata,
    ...deliveredEvent
  } = await eventBus.retrieveDeliveredEvent(req.params.id)
  const [event] = await hideStacks(req, [deliveredEvent])

  res.json({
    event: {
      ...event,
      subscribers: getEventSubscriberRuns(
        event,
        eventBus.listSubscribers?.() ?? []
      ),
      data: maskEventData(data),
    } as unknown as HttpTypes.AdminDeliveredEventDetail,
  })
}
