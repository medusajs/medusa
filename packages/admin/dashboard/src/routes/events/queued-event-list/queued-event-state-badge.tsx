import { HttpTypes } from "@medusajs/types"
import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

const STATE_COLORS: Record<
  HttpTypes.AdminQueuedEventState,
  "green" | "blue" | "orange" | "grey" | "purple"
> = {
  delivering: "green",
  queued: "blue",
  retrying: "orange",
  scheduled: "purple",
  blocked: "grey",
  held: "grey",
}

export const QueuedEventStateBadge = ({
  state,
}: {
  state: HttpTypes.AdminQueuedEventState
}) => {
  const { t } = useTranslation()

  return (
    <StatusBadge color={STATE_COLORS[state]} className="text-nowrap">
      {t(`events.queue.state.${state}`)}
    </StatusBadge>
  )
}
