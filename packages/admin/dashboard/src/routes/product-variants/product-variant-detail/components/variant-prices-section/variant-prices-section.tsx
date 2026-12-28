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

  const prices = variant.prices
    ?.filter((p) =>
      Object.keys(p.rules || {}).every((rule) => rule === "region_id")
    )
    .sort(
      (p1, p2) =>
        Number(!!p1.rules?.region_id) - Number(!!p2.rules?.region_id) ||
        p1.currency_code?.localeCompare(p2.currency_code)
    )

  const regionIds = [
    ...new Set(
      prices
        ?.map((p) => p.rules?.region_id as string | undefined)
        .filter((id): id is string => !!id)
    ),
  ]
  const { regions } = useRegions(
    { id: regionIds, fields: "id,name", limit: regionIds.length },
    { enabled: regionIds.length > 0 }
  )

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
        const regionId = price.rules?.region_id as string | undefined

        return (
          <div
            key={price.id}
            className="txt-small flex justify-between px-6 py-4 text-ui-fg-subtle"
          >
            <span className="flex items-center gap-x-2">
              <span className="font-medium">
                {price.currency_code.toUpperCase()}
              </span>
              {regionId && (
                <span className="text-ui-fg-muted">
                  {regions?.find((r) => r.id === regionId)?.name ?? regionId}
                </span>
              )}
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
