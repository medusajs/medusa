import { useDate } from "@medusajs/dashboard/hooks";
import { Badge, createDataTableColumnHelper } from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdminStoreCreditAccount } from "../../../../../types";
import { formatAmount } from "../../../../utils/format-amount";

const columnHelper = createDataTableColumnHelper<AdminStoreCreditAccount>();

export const useStoreCreditAccountTableColumns = () => {
  const { getRelativeDate } = useDate();
  const { t } = useTranslation();
  return useMemo(() => {
    return [
      columnHelper.accessor("currency_code", {
        header: t("fields.currency"),
        cell: ({ row }) => {
          return (
            <Badge size="2xsmall">
              {row.original.currency_code.toUpperCase()}
            </Badge>
          );
        },
      }),

      columnHelper.accessor("customer.email", {
        header: t("fields.customer"),
        cell: ({ row }) => {
          return row.original.customer?.email ?? "N/A";
        },
      }),

      columnHelper.accessor("balance", {
        header: t("giftCards.balance"),
        cell: ({ row }) => {
          return formatAmount(
            row.original.balance as number,
            row.original.currency_code
          );
        },
      }),

      columnHelper.accessor("credits", {
        header: t("storeCredits.credits"),
        cell: ({ row }) => {
          return formatAmount(
            row.original.credits as number,
            row.original.currency_code
          );
        },
      }),

      columnHelper.accessor("debits", {
        header: t("storeCredits.debits"),
        cell: ({ row }) => {
          return formatAmount(
            row.original.debits as number,
            row.original.currency_code
          );
        },
      }),

      columnHelper.accessor("created_at", {
        header: t("fields.createdAt"),
        cell: ({ row }) => getRelativeDate(row.original.created_at),
      }),
    ];
  }, [t, getRelativeDate]);
};
