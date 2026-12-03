import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { AdminInventoryItem } from "@medusajs/types"
import {
  Component,
  ExclamationCircleSolid,
  TriangleDownMini,
} from "@medusajs/icons"
import { UseFormReturn, useWatch } from "react-hook-form"
import { Input, Text, clx } from "@medusajs/ui"
import * as zod from "zod"

import { Thumbnail } from "../../../../../components/common/thumbnail"
import { divideDecimal } from "../../../../../lib/number-helper"
import { getFulfillableQuantity } from "../../../../../lib/order-item"
import { Form } from "../../../../../components/common/form"
import { getOverAllocatedKeys } from "./allocation-validation"
import { AllocateItemsSchema } from "./constants"
import { checkInventoryKit } from "./utils"
import { ExtendedVariant } from "../../../../product-variants/product-variant-detail/constants"
import { ExtendedLineItem } from "./order-allocate-items-form"

type OrderEditItemProps = {
  item: ExtendedLineItem & {
    variant?: ExtendedVariant
  }
  locationId?: string
  form: UseFormReturn<zod.infer<typeof AllocateItemsSchema>>
  onQuantityChange: (
    inventoryItem: AdminInventoryItem,
    lineItem: ExtendedLineItem,
    hasInventoryKit: boolean,
    value: number | null,
    isRoot?: boolean
  ) => void
}

export function OrderAllocateItemsItem({
  item,
  form,
  locationId,
  onQuantityChange,
}: OrderEditItemProps) {
  const { t } = useTranslation()

  const variant = item.variant
  const inventory = item.variant?.inventory || []

  const [isOpen, setIsOpen] = useState(false)

  const quantityField = useWatch({
    control: form.control,
    name: "quantity",
  })

  const hasInventoryKit =
    item.variant?.inventory_items &&
    checkInventoryKit(item as Parameters<typeof checkInventoryKit>[0])

  const { availableQuantity, inStockQuantity } = useMemo(() => {
    if (!variant || !locationId) {
      return {}
    }

    const locationInventory = inventory[0]?.location_levels?.find(
      (inv) => inv.location_id === locationId
    )

    if (!locationInventory) {
      return {}
    }

    return {
      availableQuantity: locationInventory.available_quantity,
      inStockQuantity: locationInventory.stocked_quantity,
    }
  }, [variant, locationId])

  const overAllocatedKeys = useMemo(
    () =>
      getOverAllocatedKeys({
        items: [item],
        quantities: quantityField ?? {},
        locationId,
      }),
    [item, quantityField, locationId]
  )

  const hasQuantityError =
    !hasInventoryKit &&
    overAllocatedKeys.includes(`${item.id}-${item.variant?.inventory?.[0]?.id}`)

  const minValue = 0

  // The root input is expressed in line item units, so the stock available for
  // it is the inventory item's availability divided by how much of that item a
  // single unit consumes. That divisor is 1 outside of a kit.
  const rootRequiredQuantity =
    item.variant?.inventory_items?.[0]?.required_quantity ?? 1

  const maxValue = Math.min(
    getFulfillableQuantity(item),
    availableQuantity != null
      ? Math.floor(divideDecimal(availableQuantity, rootRequiredQuantity))
      : Number.MAX_SAFE_INTEGER
  )

  return (
    <div className="my-2 min-w-[720px] divide-y divide-dashed rounded-xl bg-ui-bg-subtle shadow-elevation-card-rest">
      <div className="flex items-center gap-x-3 p-3 text-sm">
        <div className="flex flex-1 items-center">
          <div className="flex items-center gap-x-3">
            {hasQuantityError && (
              <ExclamationCircleSolid className="text-ui-fg-error" />
            )}
            <Thumbnail src={item.thumbnail} />
            <div className="flex flex-col">
              <div className="flex flex-row">
                <Text className="txt-small flex" as="span" weight="plus">
                  {item.product_title}
                </Text>
                {item.variant_sku && (
                  <span className="text-ui-fg-subtle">
                    {" "}
                    ({item.variant_sku})
                  </span>
                )}
                {hasInventoryKit && (
                  <Component className="ml-2 overflow-visible pt-[2px] text-ui-fg-muted" />
                )}
              </div>
              <Text as="div" className="txt-small text-ui-fg-subtle">
                {item.title}
              </Text>
            </div>
          </div>
        </div>

        <div
          className={clx(
            "flex flex-1 items-center gap-x-3",
            hasInventoryKit ? "justify-end" : "justify-between"
          )}
        >
          {!hasInventoryKit && (
            <>
              <div className="flex items-center gap-3">
                <div className="block h-[12px] w-px bg-ui-border-strong" />

                <div className="txt-small flex flex-col">
                  <span className="font-medium text-ui-fg-subtle">
                    {t("labels.available")}
                  </span>
                  <span className="text-ui-fg-muted">
                    {availableQuantity ?? "-"}
                    {availableQuantity != null &&
                      !hasInventoryKit &&
                      Number(
                        quantityField?.[
                          `${item.id}-${item.variant?.inventory?.[0].id}`
                        ]
                      ) > 0 && (
                        <span className="txt-small ml-1 text-ui-fg-error">
                          -
                          {
                            quantityField[
                              `${item.id}-${item.variant?.inventory?.[0].id}`
                            ]
                          }
                        </span>
                      )}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="block h-[12px] w-px bg-ui-border-strong" />

                <div className="txt-small flex flex-col">
                  <span className="font-medium text-ui-fg-subtle">
                    {t("labels.inStock")}
                  </span>
                  <span className="text-ui-fg-muted">
                    {inStockQuantity ?? "-"}
                  </span>
                </div>
              </div>
            </>
          )}

          <div className="flex items-center gap-3">
            <div className="block h-[12px] w-px bg-ui-border-strong" />

            <div className="txt-small mr-2 flex flex-row items-center gap-2 text-ui-fg-subtle">
              <Form.Field
                control={form.control}
                name={
                  hasInventoryKit
                    ? `quantity.${item.id}-`
                    : `quantity.${item.id}-${item.variant?.inventory?.[0].id}`
                }
                rules={{
                  required: !hasInventoryKit,
                  min: !hasInventoryKit ? minValue : undefined,
                  max: maxValue,
                }}
                render={({ field }) => {
                  return (
                    <Form.Item>
                      <Form.Control>
                        <Input
                          className="txt-small w-[46px] rounded-lg bg-ui-bg-base text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          type="number"
                          {...field}
                          disabled={!locationId}
                          onChange={(e) => {
                            const val =
                              e.target.value === ""
                                ? null
                                : Number(e.target.value)

                            if (!item.variant?.inventory?.[0]) {
                              return
                            }

                            onQuantityChange(
                              item.variant.inventory[0],
                              item,
                              !!hasInventoryKit,
                              val,
                              true
                            )
                          }}
                        />
                      </Form.Control>
                    </Form.Item>
                  )
                }}
              />{" "}
              / {item.quantity} {t("fields.qty")}
            </div>
          </div>
        </div>
      </div>

      {hasInventoryKit && (
        <div className="px-4 py-2">
          <div
            onClick={() => setIsOpen((o) => !o)}
            className="flex items-center gap-x-2"
          >
            <TriangleDownMini
              style={{ transform: `rotate(${isOpen ? -90 : 0}deg)` }}
              className="-mt-px text-ui-fg-muted"
            />
            <span className="txt-small cursor-pointer text-ui-fg-muted">
              {t("orders.allocateItems.consistsOf", {
                num: inventory.length,
              })}
            </span>
          </div>
        </div>
      )}

      {isOpen &&
        variant?.inventory?.map((i, ind) => {
          const location = i.location_levels?.find(
            (l) => l.location_id === locationId
          )

          const hasComponentError = overAllocatedKeys.includes(
            `${item.id}-${i.id}`
          )

          return (
            <div key={i.id} className="txt-small flex items-center gap-x-3 p-4">
              <div className="flex flex-1 flex-row items-center gap-3">
                {hasComponentError && (
                  <ExclamationCircleSolid className="text-ui-fg-error" />
                )}
                <div className="flex flex-col">
                  <span className="text-ui-fg-subtle">{i.title}</span>
                  <span className="text-ui-fg-muted">
                    {t("orders.allocateItems.requires", {
                      num: variant.inventory_items?.[ind]?.required_quantity,
                    })}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-row justify-between">
                <div className="flex items-center gap-3">
                  <div className="block h-[12px] w-px bg-ui-border-strong" />

                  <div className="txt-small flex flex-col">
                    <span className="font-medium text-ui-fg-subtle">
                      {t("labels.available")}
                    </span>
                    <span className="text-ui-fg-muted">
                      {location?.available_quantity ?? "-"}
                      {location?.available_quantity != null &&
                        Number(quantityField?.[`${item.id}-${i.id}`]) > 0 && (
                          <span className="txt-small ml-1 text-ui-fg-error">
                            -{quantityField[`${item.id}-${i.id}`]}
                          </span>
                        )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="block h-[12px] w-px bg-ui-border-strong" />

                  <div className="txt-small flex flex-col">
                    <span className="font-medium text-ui-fg-subtle">
                      {t("labels.inStock")}
                    </span>
                    <span className="text-ui-fg-muted">
                      {location?.stocked_quantity ?? "-"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="block h-[12px] w-px bg-ui-border-strong" />

                  <div className="txt-small mr-1 flex flex-row items-center gap-2 text-ui-fg-subtle">
                    <Form.Field
                      control={form.control}
                      name={`quantity.${item.id}-${i.id}`}
                      rules={{
                        required: true,
                        min: 0,
                        max: location?.available_quantity ?? 0,
                      }}
                      render={({ field }) => {
                        return (
                          <Form.Item>
                            <Form.Control>
                              <Input
                                className="txt-small w-[46px] rounded-lg bg-ui-bg-base text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                type="number"
                                {...field}
                                disabled={!locationId}
                                onChange={(e) => {
                                  const val =
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value)

                                  onQuantityChange(
                                    i,
                                    item,
                                    !!hasInventoryKit,
                                    val
                                  )
                                }}
                              />
                            </Form.Control>
                          </Form.Item>
                        )
                      }}
                    />
                    /{" "}
                    {item.quantity *
                      (variant.inventory_items?.[ind]?.required_quantity ??
                        0)}{" "}
                    {t("fields.qty")}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
    </div>
  )
}
