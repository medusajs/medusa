import { HttpTypes } from "@medusajs/types"
import { Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { formatWait } from "./format-wait"

export const QueueSummary = ({
  summary,
}: {
  summary: HttpTypes.AdminEventQueueSummary
}) => {
  const { t } = useTranslation()
  const { states, oldest_queued_ms: oldest } = summary

  const cards = [
    {
      label: t("events.queue.summary.ready"),
      value: states.delivering + states.queued,
      detail: t("events.queue.summary.readyDetail", {
        delivering: states.delivering,
        queued: states.queued,
      }),
    },
    {
      label: t("events.queue.summary.scheduled"),
      value: states.retrying + states.scheduled,
      detail: t("events.queue.summary.scheduledDetail", {
        retrying: states.retrying,
        scheduled: states.scheduled,
      }),
    },
    {
      label: t("events.queue.summary.blocked"),
      value: states.blocked + states.held,
      detail: t("events.queue.summary.blockedDetail", {
        blocked: states.blocked,
        held: states.held,
      }),
    },
    {
      label: t("events.queue.summary.oldest"),
      value: oldest === null ? "-" : formatWait(oldest),
      detail: t("events.queue.summary.oldestDetail"),
    },
  ]

  return (
    <dl className="bg-ui-border-base grid grid-cols-1 gap-px sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ label, value, detail }) => (
        <div key={label} className="bg-ui-bg-base flex flex-col px-6 py-4">
          <dt>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {label}
            </Text>
          </dt>
          <dd>
            <Text size="xlarge" weight="plus" className="tabular-nums">
              {value}
            </Text>
            <Text size="xsmall" className="text-ui-fg-muted">
              {detail}
            </Text>
          </dd>
        </div>
      ))}
    </dl>
  )
}
