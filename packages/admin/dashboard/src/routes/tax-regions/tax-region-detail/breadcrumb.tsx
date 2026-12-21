import { HttpTypes } from "@medusajs/types"
import { UIMatch } from "react-router-dom"

import { useTaxRegion } from "../../../hooks/api"
import { getCountryDisplayName } from "../../../lib/data/countries"

type TaxRegionDetailBreadcrumbProps = UIMatch<HttpTypes.AdminTaxRegionResponse>

export const TaxRegionDetailBreadcrumb = (
  props: TaxRegionDetailBreadcrumbProps
) => {
  const { id } = props.params || {}

  const { tax_region } = useTaxRegion(id!, undefined, {
    initialData: props.loaderData,
    enabled: Boolean(id),
  })

  if (!tax_region) {
    return null
  }

  return <span>{getCountryDisplayName(tax_region.country_code)}</span>
}

export const seo = (match: UIMatch<HttpTypes.AdminTaxRegionResponse>) => {
  const taxRegion = match.loaderData?.tax_region

  return {
    title: taxRegion
      ? getCountryDisplayName(taxRegion.country_code)
      : undefined,
  }
}
