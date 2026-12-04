import { NextFunction } from "express"
import { MedusaStoreRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * If the request carries a sales channel id in the body, we check that it's
 * in the scope of the publishable key (PK) passed in the header. A request
 * without a sales channel id is left untouched.
 *
 * @param salesChannelField - the name of the body field holding the sales channel id
 *
 * @throws If the sales channel id in the body is not in the scope defined
 *         by the PK from the header.
 */
export function ensureSalesChannelInPublishableKeyScope(
  salesChannelField: string
) {
  return async (
    req: MedusaStoreRequest<Record<string, unknown>>,
    res: MedusaResponse,
    next: NextFunction
  ) => {
    const pubKeySalesChannels =
      req.publishable_key_context?.sales_channel_ids ?? []
    const channelId = req.validatedBody?.[salesChannelField]

    if (
      typeof channelId === "string" &&
      pubKeySalesChannels.length &&
      !pubKeySalesChannels.includes(channelId)
    ) {
      req.errors = req.errors ?? []
      req.errors.push(
        `Sales channel ID in payload ${channelId} is not associated with the Publishable API Key in the header.`
      )
    }

    next()
  }
}
