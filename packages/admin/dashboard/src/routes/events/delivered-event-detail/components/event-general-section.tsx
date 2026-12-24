import { HttpTypes } from "@medusajs/types"
import { Container, Copy, Heading, StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { SectionRow } from "../../../../components/common/section"
import { useDate } from "../../../../hooks/use-date"

export const EventGeneralSection = ({
  event,
}: {
  event: HttpTypes.AdminDeliveredEventDetail
}) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const date = (value: string) =>
    getFullDate({ date: value, includeTime: true })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading className="truncate">{event.name}</Heading>
        <StatusBadge color="green">{t("events.status.delivered")}</StatusBadge>
      </div>
      <SectionRow
        title={t("events.fields.eventId")}
        value={
          <span className="flex min-w-0 items-center gap-x-1">
            <span className="truncate">{event.id}</span>
            <Copy content={event.id} className="text-ui-fg-muted" />
          </span>
        }
      />
      <SectionRow
        title={t("events.fields.createdAt")}
        value={date(event.created_at)}
      />
      <SectionRow
        title={t("events.fields.deliveredAt")}
        value={date(event.delivered_at)}
      />
      <SectionRow
        title={t("events.fields.failedAttempts")}
        value={String(event.failed_attempts)}
      />
      <SectionRow
        title={t("events.fields.orderingKey")}
        value={event.ordering_key}
      />
      <SectionRow
        title={t("events.fields.keptUntil")}
        value={date(event.expires_at)}
      />
    </Container>
  )
}
