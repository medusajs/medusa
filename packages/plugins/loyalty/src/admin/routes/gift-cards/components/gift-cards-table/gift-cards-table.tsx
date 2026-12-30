import { usePermissions } from "@medusajs/dashboard/hooks";
import { Container } from "@medusajs/ui";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import { AdminGiftCard } from "../../../../../types";
import { DataTable } from "../../../../components/data-table";
import { useGiftCards } from "../../../../hooks/api/gift-cards";
import { useGiftCardTableColumns } from "./columns";
import { useGiftCardFilters } from "./filters";
import { useGiftCardTableQuery } from "./query";

const PAGE_SIZE = 10;

export function GiftCardsTable() {
  const { t } = useTranslation();
  const queryParams = useGiftCardTableQuery({
    pageSize: PAGE_SIZE,
  });

  const {
    gift_cards: giftCards,
    isPending,
    count,
  } = useGiftCards({
    ...queryParams,
    order: queryParams.order ?? "-created_at",
    fields: "+line_item.product.title",
  });

  const columns = useGiftCardTableColumns();
  const filters = useGiftCardFilters();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission("gift_card:create");

  return (
    <Fragment>
      <Container className="p-0">
        <DataTable
          data={giftCards}
          getRowId={(row: AdminGiftCard) => row.id}
          columns={columns}
          filters={filters}
          isLoading={isPending}
          pageSize={PAGE_SIZE}
          rowCount={count}
          heading={t("giftCards.domain")}
          rowHref={(row: AdminGiftCard) => `${row.id}`}
          emptyState={{
            empty: {
              heading: t("giftCards.list.empty.heading"),
              description: t("giftCards.list.empty.description"),
            },
            filtered: {
              heading: t("general.noResultsTitle"),
              description: t("giftCards.list.filtered.description"),
            },
          }}
          actions={
            canCreate
              ? [
                  {
                    label: t("actions.create"),
                    to: "create",
                  },
                ]
              : []
          }
        />
      </Container>

      <Outlet />
    </Fragment>
  );
}
