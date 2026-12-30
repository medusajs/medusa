import { usePermissions } from "@medusajs/dashboard/hooks";
import { Container } from "@medusajs/ui";
import { Fragment } from "react";
import { Outlet } from "react-router-dom";

import { AdminProduct } from "@medusajs/framework/types";
import { useTranslation } from "react-i18next";
import { DataTable } from "../../../../../components/data-table";
import { useProducts } from "../../../../../hooks/api/products";
import { useGiftCardProductsTableColumns } from "./columns";
import { useGiftCardProductsFilters } from "./filters";
import { useGiftCardProductsTableQuery } from "./query";

const PAGE_SIZE = 10;

export function GiftCardProductsTable() {
  const { t } = useTranslation();
  const queryParams = useGiftCardProductsTableQuery({
    pageSize: PAGE_SIZE,
  });

  const {
    products: giftCardProducts,
    isPending,
    count,
  } = useProducts({
    ...queryParams,
    is_giftcard: true,
    order: queryParams.order ?? "-created_at",
  });

  const columns = useGiftCardProductsTableColumns();
  const filters = useGiftCardProductsFilters();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission("product:create");

  return (
    <Fragment>
      <Container className="p-0">
        <DataTable
          data={giftCardProducts}
          getRowId={(row: AdminProduct) => row.id}
          columns={columns}
          filters={filters}
          isLoading={isPending}
          pageSize={PAGE_SIZE}
          rowCount={count}
          enableSearch={false}
          heading={t("giftCardProducts.domain")}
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
          rowHref={(row: AdminProduct) => `${row.id}`}
          emptyState={{
            empty: {
              heading: t("giftCardProducts.list.empty.heading"),
              description: t("giftCardProducts.list.empty.description"),
            },
            filtered: {
              heading: t("general.noResultsTitle"),
              description: t("giftCardProducts.list.filtered.description"),
            },
          }}
        />
      </Container>

      <Outlet />
    </Fragment>
  );
}
