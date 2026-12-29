import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { Gift, TriangleRightMini } from "@medusajs/icons";
import { Container, StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { AdminGiftCard } from "../../types";
import { Header } from "../components/header";
import { NoRecords } from "../components/no-records";
import { SidebarLink } from "../components/sidebar-link";
import { useOrder } from "../hooks/api/order";
import { formatAmount } from "../utils/format-amount";

const OrderGiftCardsWidget = () => {
  const { t } = useTranslation();
  const params = useParams();
  const { hasPermission } = usePermissions();
  const canRead = hasPermission("gift_card:read");

  const { order } = useOrder(
    params.id!,
    {
      fields: "+gift_cards",
    },
    { enabled: canRead }
  );

  if (!canRead || !order?.gift_cards?.length) {
    return;
  }

  return (
    <Container className="divide-y p-0">
      <Header
        title={t("giftCards.domain")}
        subtitle={t("giftCards.orderWidget.subtitle")}
        tooltip={t("giftCards.orderWidget.tooltip")}
      />

      {order?.gift_cards?.length === 0 && (
        <NoRecords
          className="border-t"
          title={t("giftCards.orderWidget.emptyHeading")}
          message={t("giftCards.orderWidget.emptyDescription")}
          icon={null}
        />
      )}

      {order?.gift_cards?.map((giftCard: AdminGiftCard) => {
        const hasGiftCardExpired =
          giftCard.expires_at && new Date(giftCard.expires_at) < new Date();

        return (
          <SidebarLink
            icon={<Gift />}
            key={giftCard.id}
            labelKey={giftCard.code}
            descriptionKey={formatAmount(
              (giftCard.value as number) ?? 0,
              giftCard.currency_code
            )}
            to={`/gift-cards/${giftCard.id}`}
          >
            <>
              <StatusBadge
                color={hasGiftCardExpired ? "orange" : "green"}
                className="capitalize"
              >
                {hasGiftCardExpired
                  ? t("statuses.expired")
                  : t("statuses.active")}
              </StatusBadge>

              <TriangleRightMini className="text-ui-fg-muted" />
            </>
          </SidebarLink>
        );
      })}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
  id: "medusa:order-gift-cards-widget",
});

export default OrderGiftCardsWidget;
