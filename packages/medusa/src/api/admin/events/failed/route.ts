import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { hideStacks, resolveStoredEvents } from "../helpers"

/**
 * @since 2.26.0
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<
    undefined,
    HttpTypes.AdminFailedEventListParams
  >,
  res: MedusaResponse<HttpTypes.AdminFailedEventListResponse>
) => {
  const { skip, take = 20 } = req.queryConfig.pagination
  const order = req.validatedQuery.order === "failed_at" ? "ASC" : "DESC"

  const [events, count] = await resolveStoredEvents(
    req.scope
  ).listAndCountFailedEvents(req.filterableFields, { skip, take, order })

  res.json({
    events: (await hideStacks(
      req,
      events
    )) as unknown as HttpTypes.AdminFailedEvent[],
    count,
    offset: skip,
    limit: take,
  })
}
