import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveStoredEvents, toRetryFilters } from "../../../helpers"

/**
 * @since 2.26.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminRetryFailedEvents>,
  res: MedusaResponse<HttpTypes.AdminRetryFailedEventsPreviewResponse>
) => {
  res.json(
    await resolveStoredEvents(req.scope).previewFailedEventsRetry(
      toRetryFilters(req.validatedBody)
    )
  )
}
