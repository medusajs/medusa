import { MedusaResponse } from "@medusajs/framework/http"
import { HttpTypes, QueryContextType } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  FeatureFlag,
  isPresent,
  QueryContext,
  TRANSLATION_LIST_CACHE_TAG,
} from "@medusajs/framework/utils"
import IndexEngineFeatureFlag from "../../../feature-flags/index-engine"
import {
  prepareInventoryQuantityFields,
  wrapVariantsWithInventoryQuantityForSalesChannel,
} from "../../utils/middlewares"
import {
  addCategoryVisibilityFields,
  filterOutInternalProductCategories,
  filterVariantsLocationLevelsBySalesChannel,
  RequestWithContext,
  wrapProductsWithTaxPrices,
} from "./helpers"

export const GET = async (
  req: RequestWithContext<HttpTypes.StoreProductListParams>,
  res: MedusaResponse<HttpTypes.StoreProductListResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const context: QueryContextType = {}
  const { fields, withInventoryQuantity } = prepareInventoryQuantityFields(
    req.queryConfig.fields,
    { relation: "variants" }
  )
  req.queryConfig.fields = fields
  addCategoryVisibilityFields(req.queryConfig.fields)

  if (isPresent(req.pricingContext)) {
    context["variants"] ??= {}
    context["variants"]["calculated_price"] ??= QueryContext(
      req.pricingContext!
    )
  }

  const { data: products = [], metadata } = await query.graph(
    {
      entity: "product",
      fields: req.queryConfig.fields,
      filters: req.filterableFields,
      pagination: req.queryConfig.pagination,
      context,
    },
    {
      cache: {
        enable: true,
        tags: [TRANSLATION_LIST_CACHE_TAG],
        computeAutomaticTags: true,
      },
      locale: req.locale,
    }
  )

  await filterVariantsLocationLevelsBySalesChannel(
    req,
    products.flatMap((product) => product.variants ?? [])
  )

  if (withInventoryQuantity) {
    await wrapVariantsWithInventoryQuantityForSalesChannel(
      req,
      products.flatMap((product) => product.variants ?? [])
    )
  }

  filterOutInternalProductCategories(products)
  await wrapProductsWithTaxPrices(req, products)

  res.json({
    products,
    count: metadata!.count,
    // TODO: remove estimate_count in the next minor release
    ...(FeatureFlag.isFeatureEnabled(IndexEngineFeatureFlag.key) && {
      estimate_count: metadata!.count,
    }),
    offset: metadata!.skip,
    limit: metadata!.take,
  })
}
