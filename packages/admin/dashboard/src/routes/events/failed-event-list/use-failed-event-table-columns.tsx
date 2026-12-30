import { HttpTypes } from "@medusajs/types"
import { Text, Tooltip, createDataTableColumnHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useDate } from "../../../hooks/use-date"

const columnHelper = createDataTableColumnHelper<HttpTypes.AdminFailedEvent>()

export const useFailedEventTableColumns = ({
  selectable,
}: {
  selectable: boolean
}) => {
  const { t } = useTranslation()
  const { getFullDate, getRelativeDate } = useDate()

  return useMemo(
    () => [
      ...(selectable ? [columnHelper.select()] : []),
      columnHelper.accessor("name", {
        size: 240,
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
      columnHelper.display({
        id: "failed_subscribers",
        size: 240,
        header: t("events.fields.failedSubscriber"),
        cell: ({ row }) => {
          const { errors, missing_subscriber_ids } = row.original
          if (!errors.length) {
            return "-"
          }
          const [{ subscriber_id }, ...others] = errors
          return (
            <div className="flex min-w-0 flex-col">
              <Text size="small" leading="compact" className="truncate">
                {subscriber_id ?? t("events.unnamedSubscriber")}
                {others.length > 0 && (
                  <span className="text-ui-fg-muted">
                    {" "}
                    {t("general.plusCount", { count: others.length })}
                  </span>
                )}
              </Text>
              {subscriber_id !== null &&
                missing_subscriber_ids.includes(subscriber_id) && (
                  <Text
                    size="xsmall"
                    leading="compact"
                    className="text-ui-tag-orange-text"
                  >
                    {t("events.notRegistered")}
                  </Text>
                )}
            </div>
          )
        },
      }),
      columnHelper.display({
        id: "error",
        size: 320,
        header: t("events.fields.error"),
        cell: ({ row }) => {
          const message =
            row.original.errors[0]?.message ?? row.original.last_error
          return (
            <span className="block truncate" title={message ?? undefined}>
              {message ?? "-"}
            </span>
          )
        },
      }),
      columnHelper.accessor("failed_at", {
        size: 160,
        header: t("events.fields.failedAt"),
        cell: ({ row }) => (
          <Tooltip
            content={getFullDate({
              date: row.original.failed_at,
              includeTime: true,
            })}
          >
            <span className="truncate">
              {getRelativeDate(row.original.failed_at)}
            </span>
          </Tooltip>
        ),
        enableSorting: true,
        sortAscLabel: t("filters.sorting.dateAsc"),
        sortDescLabel: t("filters.sorting.dateDesc"),
      }),
    ],
    [t, getFullDate, getRelativeDate, selectable]
  )
}
