import { discardFailedEventsWorkflow } from "@medusajs/core-flows"
import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveStoredEvents } from "../../helpers"

/**
 * @since 2.26.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminDiscardFailedEvents>,
  res: MedusaResponse<HttpTypes.AdminDiscardFailedEventsResponse>
) => {
  resolveStoredEvents(req.scope)

  const { result } = await discardFailedEventsWorkflow(req.scope).run({
    input: req.validatedBody,
  })

  res.json({ ids: result.ids, object: "event", deleted: true })
}
