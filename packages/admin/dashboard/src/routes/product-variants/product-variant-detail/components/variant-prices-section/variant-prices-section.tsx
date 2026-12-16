import { useState } from "react"
import { useTranslation } from "react-i18next"

import { CurrencyDollar } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Button, Container, Heading } from "@medusajs/ui"

import { ActionMenu } from "../../../../../components/common/action-menu"
import { NoRecords } from "../../../../../components/common/empty-table-content"
import { useRegions } from "../../../../../hooks/api/regions"
import { getLocaleAmount } from "../../../../../lib/money-amount-helpers"
import { usePermissions } from "../../../../../providers/permissions-provider"

type VariantPricesSectionProps = {
  variant: Omit<HttpTypes.AdminProductVariant, "prices"> & {
    prices?: (HttpTypes.AdminPrice & {
      rules?: Record<string, unknown>
    })[]
  }
}

export function VariantPricesSection({ variant }: VariantPricesSectionProps) {
  const { t } = useTranslation()
  const { hasAllPermissions } = usePermissions()
  const canUpdate = hasAllPermissions([
    "product:update",
    "product_variant:create",
    "product_variant:update",
    "product_variant:delete",
  ])

  const { regions } = useRegions(
    { limit: 9999 },
    { enabled: variant.prices?.some((price) => !!price.rules?.region_id) }
  )

  const priceScope = (price: NonNullable<typeof variant.prices>[number]) => {
    const rules = Object.entries(price.rules || {}).map(
      ([attribute, value]) => {
        if (attribute === "region_id") {
          const region = regions?.find((item) => item.id === value)
          return region?.name || `${t("fields.region")}: ${String(value)}`
        }

        const label = attribute.replace(/_/g, " ")
        const ruleValue =
          typeof value === "string" ? value : JSON.stringify(value)
        return `${label}: ${ruleValue ?? String(value)}`
      }
    )

    if (price.min_quantity != null && price.rules?.min_quantity == null) {
      rules.push(`${t("fields.quantity")} ≥ ${price.min_quantity}`)
    }
    if (price.max_quantity != null && price.rules?.max_quantity == null) {
      rules.push(`${t("fields.quantity")} ≤ ${price.max_quantity}`)
    }

    return rules.length ? rules.join(" · ") : t("fields.default")
  }

  const prices = [...(variant.prices || [])].sort((p1, p2) => {
    const firstIsDefault =
      !Object.keys(p1.rules || {}).length &&
      p1.min_quantity == null &&
      p1.max_quantity == null
    const secondIsDefault =
      !Object.keys(p2.rules || {}).length &&
      p2.min_quantity == null &&
      p2.max_quantity == null
    return (
      Number(secondIsDefault) - Number(firstIsDefault) ||
      priceScope(p1).localeCompare(priceScope(p2)) ||
      p1.currency_code.localeCompare(p2.currency_code)
    )
  })

  const hasPrices = !!prices?.length
  const [pageSize, setPageSize] = useState(3)
  const displayPrices = prices?.slice(0, pageSize)

  const onShowMore = () => {
    setPageSize(pageSize + 3)
  }

  return (
    <Container className="flex flex-col divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{t("labels.prices")}</Heading>
        {canUpdate && (
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: t("actions.edit"),
                    to: `/products/${variant.product_id}/variants/${variant.id}/prices`,
                    icon: <CurrencyDollar />,
                  },
                ],
              },
            ]}
          />
        )}
      </div>
      {!hasPrices && <NoRecords className="h-60" />}
      {displayPrices?.map((price) => {
        return (
          <div
            key={price.id}
            className="txt-small flex justify-between px-6 py-4 text-ui-fg-subtle"
          >
            <span className="font-medium">
              {priceScope(price)} · {price.currency_code.toUpperCase()}
            </span>
            <span>{getLocaleAmount(price.amount, price.currency_code)}</span>
          </div>
        )
      })}
      {hasPrices && (
        <div className="txt-small flex items-center justify-between px-6 py-4 text-ui-fg-subtle">
          <span className="font-medium">
            {t("products.variant.pricesPagination", {
              total: prices.length,
              current: Math.min(pageSize, prices.length),
            })}
          </span>
          <Button
            onClick={onShowMore}
            disabled={pageSize >= prices.length}
            className="-mr-3 text-blue-500"
            variant="transparent"
          >
            {t("actions.showMore")}
          </Button>
        </div>
      )}
    </Container>
  )
}
