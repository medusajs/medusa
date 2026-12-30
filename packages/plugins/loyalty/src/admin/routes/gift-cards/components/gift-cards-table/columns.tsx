import { useDate } from "@medusajs/dashboard/hooks";
import { createDataTableColumnHelper, Text } from "@medusajs/ui";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdminGiftCard } from "../../../../../types";
import { formatAmount } from "../../../../utils/format-amount";

const columnHelper = createDataTableColumnHelper<AdminGiftCard>();

export const useGiftCardTableColumns = () => {
  const { getRelativeDate } = useDate();
  const { t } = useTranslation();
  return useMemo(() => {
    return [
      columnHelper.accessor("code", {
        header: t("fields.code"),
        cell: ({ row }) => {
          return row.original.code;
        },
      }),

      columnHelper.accessor("line_item.product.title", {
        header: t("fields.product"),
        cell: ({ row }) => {
          return (
            row.original.line_item?.product?.title ||
            t("giftCards.customGiftCard")
          );
        },
      }),

      columnHelper.accessor("created_at", {
        header: t("fields.dateIssued"),
        cell: ({ row }) => getRelativeDate(row.original.created_at),
      }),

      columnHelper.accessor("value", {
        header: t("fields.value"),
        cell: ({ row }) => {
          return formatAmount(row.original.value, row.original.currency_code);
        },
      }),
    ];
  }, [t, getRelativeDate]);
};
