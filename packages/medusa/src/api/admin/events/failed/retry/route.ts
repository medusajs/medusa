import { retryFailedEventsWorkflow } from "@medusajs/core-flows"
import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveStoredEvents, toRetryFilters } from "../../helpers"

/**
 * @since 2.26.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminRetryFailedEvents>,
  res: MedusaResponse<HttpTypes.AdminRetryFailedEventsResponse>
) => {
  resolveStoredEvents(req.scope)

  const { result } = await retryFailedEventsWorkflow(req.scope).run({
    input: toRetryFilters(req.validatedBody),
  })

  res.json(result)
}
