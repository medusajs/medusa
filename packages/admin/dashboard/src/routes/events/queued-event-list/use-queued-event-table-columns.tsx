import { HttpTypes } from "@medusajs/types"
import { Text, Tooltip, createDataTableColumnHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useDate } from "../../../hooks/use-date"
import { QueuedEventStateBadge } from "./queued-event-state-badge"

const columnHelper = createDataTableColumnHelper<HttpTypes.AdminQueuedEvent>()

export const useQueuedEventTableColumns = () => {
  const { t } = useTranslation()
  const { getFullDate, getRelativeDate } = useDate()

  return useMemo(
    () => [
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
      columnHelper.accessor("state", {
        size: 130,
        header: t("events.fields.state"),
        cell: ({ row }) => <QueuedEventStateBadge state={row.original.state} />,
      }),
      columnHelper.display({
        id: "delivery",
        size: 260,
        header: t("events.fields.delivery"),
        cell: ({ row }) => {
          const { state, due_at } = row.original
          if ((state === "retrying" || state === "scheduled") && due_at) {
            return (
              <Tooltip
                content={getFullDate({ date: due_at, includeTime: true })}
              >
                <span className="truncate">{getRelativeDate(due_at)}</span>
              </Tooltip>
            )
          }
          return (
            <span className="truncate">
              {t(`events.queue.delivery.${state}`)}
            </span>
          )
        },
      }),
      columnHelper.accessor("ordering_key", {
        size: 220,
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
      columnHelper.accessor("attempts", {
        size: 110,
        header: t("events.fields.attempts"),
        cell: ({ row }) => {
          const { attempts, max_attempts, state } = row.original
          return t("events.attemptsOf", {
            // The attempt in progress isn't counted until it ends.
            attempts: state === "delivering" ? attempts + 1 : attempts,
            max: max_attempts,
          })
        },
      }),
    ],
    [t, getFullDate, getRelativeDate]
  )
}
