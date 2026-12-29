import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolveStoredEvents } from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<
    undefined,
    HttpTypes.AdminQueuedEventListParams
  >,
  res: MedusaResponse<HttpTypes.AdminQueuedEventListResponse>
) => {
  const { skip, take = 20 } = req.queryConfig.pagination

  const [events, count] = await resolveStoredEvents(
    req.scope
  ).listAndCountQueuedEvents(req.filterableFields, { skip, take })

  res.json({
    events: events as unknown as HttpTypes.AdminQueuedEvent[],
    count,
    offset: skip,
    limit: take,
  })
}
