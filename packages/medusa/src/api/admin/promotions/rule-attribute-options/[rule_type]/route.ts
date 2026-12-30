import { HttpTypes } from "@medusajs/framework/types"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  getRuleAttributesMap,
  ruleQueryConfigurations,
  validateRuleType,
} from "../../utils"
import { filterReadableEntities } from "../../../utils/filter-readable-entities"
import {
  ApplicationMethodTargetTypeValues,
  ApplicationMethodTypeValues,
  PromotionTypeValues,
} from "@medusajs/types"

export const GET = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminGetPromotionRuleParams>,
  res: MedusaResponse<HttpTypes.AdminRuleAttributeOptionsListResponse>
) => {
  const { rule_type: ruleType } = req.params

  validateRuleType(ruleType)

  const attributes =
    getRuleAttributesMap({
      promotionType: req.query.promotion_type as PromotionTypeValues,
      applicationMethodType: req.query
        .application_method_type as ApplicationMethodTypeValues,
      applicationMethodTargetType: req.query
        .application_method_target_type as ApplicationMethodTargetTypeValues,
    })[ruleType] || []

  const resourceOf = (attributeId: string) =>
    ruleQueryConfigurations[attributeId]?.readPolicyResource
  const readableResources = new Set(
    await filterReadableEntities(
      req,
      attributes.flatMap((attribute) => resourceOf(attribute.id) ?? [])
    )
  )

  res.json({
    attributes: attributes.filter((attribute) => {
      const resource = resourceOf(attribute.id)
      return !resource || readableResources.has(resource)
    }),
  })
}
