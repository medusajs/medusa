import { updateOrderChangeWorkflow } from "@medusajs/core-flows"
import { HttpTypes, RemoteQueryFunction } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { stripOrderTransferTokens } from "../../utils/strip-order-transfer-tokens"

/**
 * @since 2.12.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<
    HttpTypes.AdminUpdateOrderChange,
    HttpTypes.AdminOrderChangesFilters
  >,
  res: MedusaResponse<HttpTypes.AdminOrderChangeResponse>
) => {
  const { id } = req.params
  const { carry_over_promotions, internal_note } = req.validatedBody
  const query = req.scope.resolve<RemoteQueryFunction>(
    ContainerRegistrationKeys.QUERY
  )

  const workflow = updateOrderChangeWorkflow(req.scope)
  await workflow.run({
    input: {
      id,
      carry_over_promotions,
      internal_note,
    },
  })

  const result = await query.graph({
    entity: "order_change",
    filters: {
      ...req.filterableFields,
      id,
    },
    fields: req.queryConfig.fields,
  })

  const orderChange = result.data[0]

  res.status(200).json({
    order_change: {
      ...orderChange,
      actions: stripOrderTransferTokens(orderChange.actions),
    },
  })
}
