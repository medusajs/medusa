import { Buildings, XCircle } from "@medusajs/icons"
import { AdminOrder, AdminOrderLineItem } from "@medusajs/types"
import {
  Button,
  Container,
  Copy,
  Heading,
  Label,
  Prompt,
  StatusBadge,
  Switch,
  Text,
  Tooltip,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { format } from "date-fns"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useNavigate } from "react-router-dom"
import { ActionMenu } from "../../../../../components/common/action-menu"
import { Skeleton } from "../../../../../components/common/skeleton"
import { Thumbnail } from "../../../../../components/common/thumbnail"
import {
  useCancelOrderFulfillment,
  useMarkOrderFulfillmentAsDelivered,
} from "../../../../../hooks/api/orders"
import { useStockLocation } from "../../../../../hooks/api/stock-locations"
import {
  useCanFilterShippingOptionsByLocation,
  useFulfillmentPermissions,
  useOrderPermissions,
  useStockLocationPermissions,
} from "../../../../../hooks/use-resource-permissions"
import { formatProvider } from "../../../../../lib/format-provider"
import { getLocaleAmount } from "../../../../../lib/money-amount-helpers"
import { FulfillmentSetType } from "../../../../locations/common/constants"
import { ExtendedOrderFulfillment, ExtendedOrder } from "../../constants"

type OrderFulfillmentSectionProps = {
  order: ExtendedOrder
}

export const OrderFulfillmentSection = ({
  order,
}: OrderFulfillmentSectionProps) => {
  const fulfillments = order.fulfillments || []

  return (
    <div className="flex flex-col gap-y-3">
      <UnfulfilledItemBreakdown order={order} />
      {fulfillments.map((f, index) => (
        <Fulfillment key={f.id} index={index} fulfillment={f} order={order} />
      ))}
    </div>
  )
}

const UnfulfilledItem = ({
  item,
  currencyCode,
}: {
  item: AdminOrderLineItem
  currencyCode: string
}) => {
  return (
    <div
      key={item.id}
      className="text-ui-fg-subtle grid grid-cols-2 items-start px-6 py-4"
    >
      <div className="flex items-start gap-x-4">
        <Thumbnail src={item.thumbnail} />
        <div>
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className="text-ui-fg-base"
          >
            {item.title}
          </Text>
          {item.variant_sku && (
            <div className="flex items-center gap-x-1">
              <Text size="small">{item.variant_sku}</Text>
              <Copy content={item.variant_sku} className="text-ui-fg-muted" />
            </div>
          )}
          <Text size="small">
            {item.variant?.options?.map((o) => o.value).join(" · ")}
          </Text>
        </div>
      </div>
      <div className="grid grid-cols-3 items-center gap-x-4">
        <div className="flex items-center justify-end">
          <Text size="small">
            {getLocaleAmount(item.unit_price, currencyCode)}
          </Text>
        </div>
        <div className="flex items-center justify-end">
          <Text>
            <span className="tabular-nums">
              {item.quantity - item.detail.fulfilled_quantity}
            </span>
            x
          </Text>
        </div>
        <div className="flex items-center justify-end">
          <Text size="small">
            {getLocaleAmount((item.subtotal as number) || 0, currencyCode)}
          </Text>
        </div>
      </div>
    </div>
  )
}

const UnfulfilledItemBreakdown = ({ order }: { order: AdminOrder }) => {
  // Create an array of order items that haven't been fulfilled or at least not fully fulfilled
  const unfulfilledItemsWithShipping = order.items!.filter(
    (i) => i.requires_shipping && i.detail.fulfilled_quantity < i.quantity
  )

  const unfulfilledItemsWithoutShipping = order.items!.filter(
    (i) => !i.requires_shipping && i.detail.fulfilled_quantity < i.quantity
  )

  return (
    <>
      {!!unfulfilledItemsWithShipping.length && (
        <UnfulfilledItemDisplay
          order={order}
          unfulfilledItems={unfulfilledItemsWithShipping}
          requiresShipping={true}
        />
      )}

      {!!unfulfilledItemsWithoutShipping.length && (
        <UnfulfilledItemDisplay
          order={order}
          unfulfilledItems={unfulfilledItemsWithoutShipping}
          requiresShipping={false}
        />
      )}
    </>
  )
}

const UnfulfilledItemDisplay = ({
  order,
  unfulfilledItems,
  requiresShipping = false,
}: {
  order: AdminOrder
  unfulfilledItems: AdminOrderLineItem[]
  requiresShipping: boolean
}) => {
  const { t } = useTranslation()
  const { canUpdate: canUpdateOrder } = useOrderPermissions()
  const { canCreate: canCreateFulfillment } = useFulfillmentPermissions()
  const canSelectShippingOption = useCanFilterShippingOptionsByLocation()

  const canFulfill =
    canCreateFulfillment && canUpdateOrder && canSelectShippingOption

  if (order.status === "canceled") {
    return
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{t("orders.fulfillment.unfulfilledItems")}</Heading>

        <div className="flex items-center gap-x-4">
          {requiresShipping && (
            <StatusBadge color="red" className="text-nowrap">
              {t("orders.fulfillment.requiresShipping")}
            </StatusBadge>
          )}

          <StatusBadge color="red" className="text-nowrap">
            {t("orders.fulfillment.awaitingFulfillmentBadge")}
          </StatusBadge>

          {canFulfill && (
            <ActionMenu
              groups={[
                {
                  actions: [
                    {
                      label: t("orders.fulfillment.fulfillItems"),
                      icon: <Buildings />,
                      to: `/orders/${order.id}/fulfillment?requires_shipping=${requiresShipping}`,
                    },
                  ],
                },
              ]}
            />
          )}
        </div>
      </div>
      <div>
        {unfulfilledItems.map((item: AdminOrderLineItem) => (
          <UnfulfilledItem
            key={item.id}
            item={item}
            currencyCode={order.currency_code}
          />
        ))}
      </div>
    </Container>
  )
}

const Fulfillment = ({
  fulfillment,
  order,
  index,
}: {
  fulfillment: ExtendedOrderFulfillment
  order: ExtendedOrder
  index: number
}) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const navigate = useNavigate()
  const { canUpdate: canUpdateOrder } = useOrderPermissions()
  const { canUpdate: canUpdateFulfillment } = useFulfillmentPermissions()
  const { canRead: canReadStockLocations } = useStockLocationPermissions()

  const canManage = canUpdateFulfillment && canUpdateOrder

  const showLocation = !!fulfillment.location_id && canReadStockLocations

  const isPickUpFulfillment =
    fulfillment.shipping_option?.service_zone?.fulfillment_set?.type ===
    FulfillmentSetType.Pickup

  const { stock_location, isError } = useStockLocation(
    fulfillment.location_id!,
    undefined,
    {
      enabled: showLocation,
    }
  )

  let statusText = fulfillment.requires_shipping
    ? isPickUpFulfillment
      ? t("orders.fulfillment.status.awaitingPickup")
      : t("orders.fulfillment.status.awaitingShipping")
    : t("orders.fulfillment.status.awaitingDelivery")
  let statusColor: "blue" | "green" | "red" = "blue"
  let statusTimestamp = fulfillment.created_at

  if (fulfillment.canceled_at) {
    statusText = t("orders.fulfillment.status.canceled")
    statusColor = "red"
    statusTimestamp = fulfillment.canceled_at
  } else if (fulfillment.delivered_at) {
    statusText = t("orders.fulfillment.status.delivered")
    statusColor = "green"
    statusTimestamp = fulfillment.delivered_at
  } else if (fulfillment.shipped_at) {
    statusText = t("orders.fulfillment.status.shipped")
    statusColor = "green"
    statusTimestamp = fulfillment.shipped_at
  }

  const { mutateAsync } = useCancelOrderFulfillment(order.id, fulfillment.id)
  const { mutateAsync: markAsDelivered } = useMarkOrderFulfillmentAsDelivered(
    order.id,
    fulfillment.id
  )

  const showShippingButton =
    canManage &&
    !fulfillment.canceled_at &&
    !fulfillment.shipped_at &&
    !fulfillment.delivered_at &&
    fulfillment.requires_shipping &&
    !isPickUpFulfillment

  const showDeliveryButton =
    canManage && !fulfillment.canceled_at && !fulfillment.delivered_at

  const [sendNotification, setSendNotification] = useState(
    !order.no_notification
  )
  const [showDeliveredPrompt, setShowDeliveredPrompt] = useState(false)

  const handleMarkAsDelivered = () => {
    setShowDeliveredPrompt(true)
  }

  const handleCancelDeliveredPrompt = () => {
    setShowDeliveredPrompt(false)
  }

  const handleConfirmDelivered = async () => {
    setShowDeliveredPrompt(false)
    await markAsDelivered(
      { no_notification: !sendNotification },
      {
        onSuccess: () => {
          toast.success(
            t(
              isPickUpFulfillment
                ? "orders.fulfillment.toast.fulfillmentPickedUp"
                : "orders.fulfillment.toast.fulfillmentDelivered"
            )
          )
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  }

  const handleCancel = async () => {
    if (fulfillment.shipped_at) {
      toast.warning(t("orders.fulfillment.toast.fulfillmentShipped"))
      return
    }

    const res = await prompt({
      title: t("general.areYouSure"),
      description: t("orders.fulfillment.cancelWarning"),
      confirmText: t("actions.continue"),
      cancelText: t("actions.cancel"),
    })

    if (res) {
      await mutateAsync(
        {},
        {
          onSuccess: () => {
            toast.success(t("orders.fulfillment.toast.canceled"))
          },
          onError: (e) => {
            toast.error(e.message)
          },
        }
      )
    }
  }

  const isValidUrl = (url?: string) => {
    if (!url || url.length === 0 || url === "#") {
      return false
    }
    try {
      const parsed = new URL(url)
      return parsed.protocol === "http:" || parsed.protocol === "https:"
    } catch {
      return false
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">
          {t("orders.fulfillment.number", {
            number: index + 1,
          })}
        </Heading>
        <div className="flex items-center gap-x-4">
          <Tooltip
            content={format(
              new Date(statusTimestamp),
              "dd MMM, yyyy, HH:mm:ss"
            )}
          >
            <StatusBadge color={statusColor} className="text-nowrap">
              {statusText}
            </StatusBadge>
          </Tooltip>
          {canManage && (
            <ActionMenu
              groups={[
                {
                  actions: [
                    {
                      label: t("actions.cancel"),
                      icon: <XCircle />,
                      onClick: handleCancel,
                      disabled:
                        !!fulfillment.canceled_at ||
                        !!fulfillment.shipped_at ||
                        !!fulfillment.delivered_at,
                    },
                  ],
                },
              ]}
            />
          )}
        </div>
      </div>
      <div className="text-ui-fg-subtle grid grid-cols-2 items-start px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          {t("orders.fulfillment.itemsLabel")}
        </Text>
        <ul>
          {fulfillment.items.map((f_item) => (
            <li key={f_item.line_item_id}>
              <Text size="small" leading="compact">
                {f_item.quantity}x {f_item.title}
              </Text>
            </li>
          ))}
        </ul>
      </div>
      {showLocation && (
        <div className="text-ui-fg-subtle grid grid-cols-2 items-center px-6 py-4">
          <Text size="small" leading="compact" weight="plus">
            {t("orders.fulfillment.shippingFromLabel")}
          </Text>
          {isError ? (
            <Text size="small" leading="compact">
              {t("orders.fulfillment.locationUnavailable")}
            </Text>
          ) : stock_location ? (
            <Link
              to={`/settings/locations/${stock_location.id}`}
              className="text-ui-fg-interactive transition-fg hover:text-ui-fg-interactive-hover"
            >
              <Text size="small" leading="compact">
                {stock_location.name}
              </Text>
            </Link>
          ) : (
            <Skeleton className="w-16" />
          )}
        </div>
      )}
      <div className="text-ui-fg-subtle grid grid-cols-2 items-center px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          {t("fields.provider")}
        </Text>

        <Text size="small" leading="compact">
          {formatProvider(fulfillment.provider_id)}
        </Text>
      </div>
      <div className="text-ui-fg-subtle grid grid-cols-2 items-start px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          {t("orders.fulfillment.trackingLabel")}
        </Text>
        <div>
          {fulfillment.labels && fulfillment.labels.length > 0 ? (
            <ul>
              {fulfillment.labels.map((tlink) => {
                const hasTrackingUrl = isValidUrl(tlink.tracking_url)
                const hasLabelUrl = isValidUrl(tlink.label_url)

                if (hasTrackingUrl || hasLabelUrl) {
                  return (
                    <li key={tlink.tracking_number}>
                      {hasTrackingUrl && (
                        <a
                          href={tlink.tracking_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ui-fg-interactive transition-fg hover:text-ui-fg-interactive-hover"
                        >
                          <Text size="small" leading="compact" as="span">
                            {tlink.tracking_number}
                          </Text>
                        </a>
                      )}
                      {hasTrackingUrl && hasLabelUrl && " - "}
                      {hasLabelUrl && (
                        <a
                          href={tlink.label_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-ui-fg-interactive transition-fg hover:text-ui-fg-interactive-hover"
                        >
                          <Text size="small" leading="compact" as="span">
                            Label
                          </Text>
                        </a>
                      )}
                    </li>
                  )
                }

                return (
                  <li key={tlink.tracking_number}>
                    <Text size="small" leading="compact">
                      {tlink.tracking_number}
                    </Text>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Text size="small" leading="compact">
              -
            </Text>
          )}
        </div>
      </div>

      {(showShippingButton || showDeliveryButton) && (
        <div className="bg-ui-bg-subtle flex items-center justify-end gap-x-2 rounded-b-xl px-4 py-4">
          {showDeliveryButton && (
            <Button onClick={handleMarkAsDelivered} variant="secondary">
              {t(
                isPickUpFulfillment
                  ? "orders.fulfillment.markAsPickedUp"
                  : "orders.fulfillment.markAsDelivered"
              )}
            </Button>
          )}

          {showShippingButton && (
            <Button
              onClick={() => navigate(`./${fulfillment.id}/create-shipment`)}
              variant="secondary"
            >
              {t("orders.fulfillment.markAsShipped")}
            </Button>
          )}
        </div>
      )}

      <Prompt open={showDeliveredPrompt} variant="confirmation">
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>{t("general.areYouSure")}</Prompt.Title>
            <Prompt.Description>
              {t("orders.fulfillment.markAsDeliveredWarning")}
            </Prompt.Description>
          </Prompt.Header>
          <div className="border-ui-border-base mt-6 flex items-center justify-between border-y border-dotted p-6">
            <Label
              htmlFor={`send-notification-${fulfillment.id}`}
              className="txt-compact-small text-ui-fg-subtle"
            >
              {t("orders.returns.sendNotification")}
            </Label>
            <Switch
              id={`send-notification-${fulfillment.id}`}
              dir="ltr"
              className="rtl:rotate-180"
              checked={sendNotification}
              onCheckedChange={setSendNotification}
            />
          </div>
          <Prompt.Footer>
            <Prompt.Cancel onClick={handleCancelDeliveredPrompt}>
              {t("actions.cancel")}
            </Prompt.Cancel>
            <Prompt.Action onClick={handleConfirmDelivered}>
              {t("actions.continue")}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </Container>
  )
}
