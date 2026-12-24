import { HttpTypes } from "@medusajs/types"
import { Badge, Text, Tooltip, createDataTableColumnHelper } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { EVENTS_PATH } from "../common/constants"

const columnHelper =
  createDataTableColumnHelper<HttpTypes.AdminEventSubscriber>()

export const useEventSubscriberTableColumns = () => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      columnHelper.accessor("id", {
        size: 260,
        header: t("events.fields.subscriber"),
        cell: ({ row }) => {
          const { id, registered, in_process } = row.original
          return (
            <div className="flex min-w-0 items-center gap-x-2">
              <Text
                size="small"
                leading="compact"
                weight="plus"
                className="truncate"
                title={id ?? undefined}
              >
                {id ?? t("events.unnamedSubscriber")}
              </Text>
              {!registered && (
                <Tooltip content={t("events.subscribers.notRegisteredHint")}>
                  <Badge size="2xsmall" color="orange" className="shrink-0">
                    {t("events.notRegistered")}
                  </Badge>
                </Tooltip>
              )}
              {in_process && (
                <Tooltip content={t("events.subscribers.inProcessHint")}>
                  <Badge size="2xsmall" className="shrink-0">
                    {t("events.subscribers.inProcess")}
                  </Badge>
                </Tooltip>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor("events", {
        size: 280,
        header: t("events.fields.listensTo"),
        cell: ({ row }) => {
          const { events } = row.original
          if (!events.length) {
            return "-"
          }
          const names = events.map((name) => {
            return name === "*" ? t("events.subscribers.everyEvent") : name
          })
          if (names.length === 1) {
            return <span className="truncate">{names[0]}</span>
          }
          return (
            <Tooltip
              content={
                <ul className="max-h-60 overflow-y-auto">
                  {names.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              }
            >
              <span className="flex min-w-0 gap-x-1">
                <span className="truncate">{names[0]}</span>
                <span className="text-ui-fg-muted shrink-0">
                  {t("general.plusCount", { count: names.length - 1 })}
                </span>
              </span>
            </Tooltip>
          )
        },
      }),
      columnHelper.accessor("source", {
        size: 280,
        header: t("events.fields.source"),
        cell: ({ row }) => (
          <span
            className="block truncate"
            title={row.original.source ?? undefined}
          >
            {row.original.source ?? "-"}
          </span>
        ),
      }),
      columnHelper.accessor("failed_count", {
        size: 130,
        header: t("events.fields.failedEvents"),
        cell: ({ row }) => {
          const { id, failed_count } = row.original
          if (!failed_count) {
            return "-"
          }
          return (
            <Link
              to={`${EVENTS_PATH}?subscriber_id=${encodeURIComponent(
                JSON.stringify([id])
              )}`}
              className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
            >
              {failed_count}
            </Link>
          )
        },
      }),
    ],
    [t]
  )
}
