import { useDate } from "@medusajs/dashboard/hooks";
import { createDataTableColumnHelper, Text } from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdminTransaction } from "../../../../../../types";
import DisplayId from "../../../../../components/display-id";
import { formatAmount } from "../../../../../utils/format-amount";

const columnHelper = createDataTableColumnHelper<AdminTransaction>();

export const useTransactionsTableColumns = () => {
  const { getFullDate } = useDate();
  const { t } = useTranslation();
  return useMemo(() => {
    return [
      columnHelper.accessor("id", {
        header: t("fields.id"),
        cell: ({ row }) => {
          return <DisplayId id={row.original.id} />;
        },
      }),

      columnHelper.accessor("created_at", {
        header: t("fields.createdAt"),
        cell: ({ row }) => getFullDate({ date: row.original.created_at }),
      }),

      columnHelper.accessor("note", {
        header: t("fields.description"),
        cell: ({ row }) => row.original.note,
      }),

      columnHelper.accessor("note", {
        header: t("fields.note"),
        cell: ({ row }) => {
          return (
            <Text title={row.original.note} className="max-w-[300px] truncate">
              {row.original.note || "-"}
            </Text>
          );
        },
      }),

      columnHelper.accessor("amount", {
        header: t("fields.amount"),
        cell: ({ row }) => {
          const isDebit = row.original.type === "debit";

          return (
            row.original.account.currency_code &&
            formatAmount(
              (row.original.amount as number) * (isDebit ? -1 : 1),
              row.original.account.currency_code
            )
          );
        },
      }),
    ];
  }, [t, getFullDate]);
};
