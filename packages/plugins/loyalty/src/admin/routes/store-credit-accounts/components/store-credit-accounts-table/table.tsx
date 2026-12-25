import { usePermissions } from "@medusajs/dashboard/hooks";
import { Container } from "@medusajs/ui";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import { AdminStoreCreditAccount } from "../../../../../types";
import { DataTable } from "../../../../components/data-table";
import { useStoreCreditAccounts } from "../../../../hooks/api/store-credit-accounts";
import { useStoreCreditAccountTableColumns } from "./columns";
import { useStoreCreditAccountFilters } from "./filters";
import { useStoreCreditAccountsTableQuery } from "./query";

const PAGE_SIZE = 10;

export function StoreCreditAccountsTable() {
  const { t } = useTranslation();
  const queryParams = useStoreCreditAccountsTableQuery({
    pageSize: PAGE_SIZE,
  });

  const {
    store_credit_accounts: storeCreditAccounts,
    isPending,
    count,
  } = useStoreCreditAccounts({
    ...queryParams,
    order: queryParams.order ?? "-created_at",
  });

  const columns = useStoreCreditAccountTableColumns();
  const filters = useStoreCreditAccountFilters();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission("store_credit_account:create");

  return (
    <Fragment>
      <Container className="p-0">
        <DataTable
          data={storeCreditAccounts ?? []}
          getRowId={(row: AdminStoreCreditAccount) => row.id}
          columns={columns}
          filters={filters}
          isLoading={isPending}
          pageSize={PAGE_SIZE}
          rowCount={count}
          enableSearch={false}
          heading={t("storeCredits.accounts")}
          rowHref={(row: AdminStoreCreditAccount) => `${row.id}`}
          emptyState={{
            empty: {
              heading: t("storeCredits.list.empty.heading"),
              description: t("storeCredits.list.empty.description"),
            },
            filtered: {
              heading: t("general.noResultsTitle"),
              description: t("storeCredits.list.filtered.description"),
            },
          }}
          actions={
            canCreate
              ? [
                  {
                    label: t("actions.create"),
                    to: "/store-credit-accounts/create",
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
