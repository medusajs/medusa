import { Container } from "@medusajs/ui";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";

import { AdminTransaction } from "../../../../../../types";
import { DataTable } from "../../../../../components/data-table";
import { useStoreCreditAccountTransactions } from "../../../../../hooks/api/transactions";
import { useTransactionsTableColumns } from "./columns";
import { useTransactionsTableFilters } from "./filters";
import { useTransactionsTableQuery } from "./query";

const PAGE_SIZE = 10;

export function TransactionsTable({ id }: { id: string }) {
  const { t } = useTranslation();
  const queryParams = useTransactionsTableQuery({
    pageSize: PAGE_SIZE,
  });

  const { transactions, isLoading, count } = useStoreCreditAccountTransactions(
    id!,
    {
      ...queryParams,
      order: queryParams.order ?? "-created_at",
      fields: "*account",
    }
  );

  const columns = useTransactionsTableColumns();
  const filters = useTransactionsTableFilters({});

  return (
    <Fragment>
      <Container className="p-0">
        <DataTable
          data={transactions ?? []}
          getRowId={(row: AdminTransaction) => row.id}
          columns={columns}
          filters={filters}
          isLoading={isLoading}
          pageSize={PAGE_SIZE}
          rowCount={count}
          enableSearch={false}
          heading={t("storeCredits.transactions.title")}
          emptyState={{
            empty: {
              heading: t("storeCredits.transactions.empty.heading"),
            },
            filtered: {
              heading: t("general.noResultsTitle"),
              description: t("storeCredits.transactions.filtered.description"),
            },
          }}
        />
      </Container>

      <Outlet />
    </Fragment>
  );
}
