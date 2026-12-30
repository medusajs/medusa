import { useMemo } from "react";
import { useDate, usePermissions } from "@medusajs/dashboard/hooks";
import { Calendar } from "@medusajs/icons";
import {
  Badge,
  Container,
  Copy,
  Heading,
  StatusBadge,
  Text,
} from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AdminGiftCard } from "../../../../../types";
import { ActionMenu } from "../../../../components/action-menu";
import { SectionRow } from "../../../../components/section-row";
import { Thumbnail } from "../../../../components/thumbnail";
import { formatAmount } from "../../../../utils/format-amount";

const GiftCardGeneralSection = ({ giftCard }: { giftCard: AdminGiftCard }) => {
  const { t } = useTranslation();
  const { getFullDate, getRelativeDate } = useDate();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("gift_card:update");

  const hasGiftCardExpired = useMemo(() => {
    return giftCard.expires_at && new Date(giftCard.expires_at) < new Date();
  }, [giftCard.expires_at]);

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <div className="flex items-center gap-x-1">
            <Heading>#{giftCard.code}</Heading>
            <Copy content={`${giftCard.code}`} className="text-ui-fg-muted" />
          </div>

          <Text size="small" className="text-ui-fg-subtle">
            {getFullDate({
              date: giftCard.created_at,
              includeTime: true,
            })}
          </Text>
        </div>

        <div className="flex items-center gap-x-4">
          {hasGiftCardExpired && (
            <StatusBadge color="orange">{t("statuses.expired")}</StatusBadge>
          )}
          {canUpdate && (
            <ActionMenu
              groups={[
                {
                  actions: [
                    {
                      icon: <Calendar />,
                      label: t("giftCards.expiration.edit"),
                      to: "expiration",
                    },
                  ],
                },
              ]}
            />
          )}
        </div>
      </div>

      {giftCard.line_item?.product && (
        <SectionRow
          title={t("giftCards.giftCardProduct")}
          value={
            <Link
              to={`/products/${giftCard.line_item?.product?.id}`}
              className="text-ui-fg-base text-sm"
            >
              <div className="flex h-full w-full max-w-[250px] items-center gap-x-3 overflow-hidden">
                <div className="w-fit shrink-0">
                  <Thumbnail
                    size="small"
                    src={giftCard.line_item?.product?.thumbnail}
                  />
                </div>
                <span
                  title={giftCard.line_item?.product?.title}
                  className="truncate"
                >
                  {giftCard.line_item?.product?.title}
                </span>
              </div>
            </Link>
          }
        />
      )}

      <SectionRow
        title={t("fields.currency")}
        value={
          <Badge size="xsmall" className="text-ui-fg-base rounded-xl px-2">
            {giftCard.currency_code.toUpperCase()}
          </Badge>
        }
      />

      <SectionRow
        title={t("fields.value")}
        value={formatAmount(giftCard.value, giftCard.currency_code)}
      />

      <SectionRow
        title={t("giftCards.expiration.label")}
        value={
          giftCard.expires_at
            ? getFullDate({ date: giftCard.expires_at, includeTime: true })
            : "-"
        }
      />

      <SectionRow
        title={t("giftCards.creationDate")}
        value={getRelativeDate(giftCard.created_at)}
      />
    </Container>
  );
};

export default GiftCardGeneralSection;
