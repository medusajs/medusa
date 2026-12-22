import { ArrowUpRightOnBox } from "@medusajs/icons"
import { Button, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { EVENTS_GUIDE_URL } from "./constants"

/**
 * Shown when the event bus in use doesn't store events.
 */
export const EventsUnsupported = () => {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col items-center gap-y-4 px-6 py-16 text-center">
      <div className="flex max-w-[420px] flex-col gap-y-1">
        <Text size="small" leading="compact" weight="plus">
          {t("events.unsupported.heading")}
        </Text>
        <Text size="small" className="text-ui-fg-subtle">
          {t("events.unsupported.description")}
        </Text>
      </div>
      <Button size="small" variant="secondary" asChild>
        <a href={EVENTS_GUIDE_URL} target="_blank" rel="noreferrer">
          {t("events.unsupported.action")}
          <ArrowUpRightOnBox className="text-ui-fg-muted" />
        </a>
      </Button>
    </div>
  )
}
