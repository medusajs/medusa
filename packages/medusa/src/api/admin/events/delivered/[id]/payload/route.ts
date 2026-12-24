import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveStoredEvents } from "../../../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminDeliveredEventPayloadResponse>
) => {
  const { data, metadata } = await resolveStoredEvents(
    req.scope
  ).retrieveDeliveredEvent(req.params.id)

  res.json({ payload: { data, metadata } })
}
