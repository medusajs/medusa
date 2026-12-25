import { HttpTypes } from "@medusajs/types"
import { Text, Tooltip, createDataTableColumnHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useDate } from "../../../hooks/use-date"

const columnHelper =
  createDataTableColumnHelper<HttpTypes.AdminDeliveredEvent>()

export const useDeliveredEventTableColumns = () => {
  const { t } = useTranslation()
  const { getFullDate, getRelativeDate } = useDate()

  return useMemo(
    () => [
      columnHelper.accessor("name", {
        size: 280,
        header: t("events.fields.event"),
        cell: ({ row }) => (
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className="truncate"
          >
            {row.original.name}
          </Text>
        ),
      }),
      columnHelper.accessor("completed_subscriber_ids", {
        size: 160,
        header: t("events.fields.handledBy"),
        cell: ({ row }) =>
          t("events.delivered.subscribers", {
            count: row.original.completed_subscriber_ids.length,
          }),
      }),
      columnHelper.accessor("failed_attempts", {
        size: 140,
        header: t("events.fields.failedAttempts"),
        cell: ({ row }) => row.original.failed_attempts || "-",
      }),
      columnHelper.accessor("ordering_key", {
        size: 200,
        header: t("events.fields.orderingKey"),
        cell: ({ row }) => (
          <span
            className="block truncate"
            title={row.original.ordering_key ?? undefined}
          >
            {row.original.ordering_key ?? "-"}
          </span>
        ),
      }),
      columnHelper.accessor("delivered_at", {
        size: 160,
        header: t("events.fields.deliveredAt"),
        cell: ({ row }) => (
          <Tooltip
            content={getFullDate({
              date: row.original.delivered_at,
              includeTime: true,
            })}
          >
            <span className="truncate">
              {getRelativeDate(row.original.delivered_at)}
            </span>
          </Tooltip>
        ),
        enableSorting: true,
        sortAscLabel: t("filters.sorting.dateAsc"),
        sortDescLabel: t("filters.sorting.dateDesc"),
      }),
    ],
    [t, getFullDate, getRelativeDate]
  )
}
