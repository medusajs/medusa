import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveEventBus, storesEvents } from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminEventSummaryResponse>
) => {
  const eventBus = resolveEventBus(req.scope)

  res.json({
    summary: storesEvents(eventBus)
      ? await eventBus.retrieveQueueSummary()
      : null,
  })
}
