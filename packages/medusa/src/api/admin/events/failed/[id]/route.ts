import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  getFailedEventSubscribers,
  hideStacks,
  maskEventData,
  resolveStoredEvents,
} from "../../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminFailedEventResponse>
) => {
  const eventBus = resolveStoredEvents(req.scope)
  const {
    data,
    metadata: _metadata,
    ...failedEvent
  } = await eventBus.retrieveFailedEvent(req.params.id)
  const [event] = await hideStacks(req, [failedEvent])

  res.json({
    event: {
      ...event,
      subscribers: getFailedEventSubscribers(
        event,
        eventBus.listSubscribers?.() ?? []
      ),
      data: maskEventData(data),
    } as unknown as HttpTypes.AdminFailedEventDetail,
  })
}
