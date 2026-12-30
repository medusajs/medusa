import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { StoreProductCategoryResponse } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { StoreProductCategoryParamsType } from "../validators"
import { filterProductsBySalesChannels } from "../../utils/filter-products-by-sales-channels"
import { publishedProductsContext } from "../../utils/published-products-context"
import {
  addNestedCategoryVisibilityFields,
  removeHiddenNestedCategories,
} from "../helpers"

export const GET = async (
  req: AuthenticatedMedusaRequest<StoreProductCategoryParamsType>,
  res: MedusaResponse<StoreProductCategoryResponse>
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  addNestedCategoryVisibilityFields(req.queryConfig.fields)

  const { data: categories } = await query.graph(
    {
      entity: "product_category",
      filters: { id: req.params.id, ...req.filterableFields },
      fields: req.queryConfig.fields,
      context: publishedProductsContext(),
    },
    {
      locale: req.locale,
    }
  )

  const category = categories[0]

  if (!category) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product category with id: ${req.params.id} was not found`
    )
  }

  removeHiddenNestedCategories([category])
  await filterProductsBySalesChannels(req, category)

  res.json({ product_category: category })
}
