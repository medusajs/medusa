import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { getEventSubscribers, resolveEventBus, storesEvents } from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminEventSubscriberListResponse>
) => {
  const eventBus = resolveEventBus(req.scope)

  const subscribers = getEventSubscribers(
    eventBus.listSubscribers?.() ?? [],
    storesEvents(eventBus) ? await eventBus.countFailedEventsBySubscriber() : {}
  )

  res.json({ subscribers, count: subscribers.length })
}
