import { ArrowPath, Trash } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import {
  Button,
  Container,
  Copy,
  Heading,
  InlineTip,
  StatusBadge,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { ActionMenu } from "../../../../components/common/action-menu"
import { SectionRow } from "../../../../components/common/section"
import { useDiscardFailedEvents } from "../../../../hooks/api/events"
import { useDate } from "../../../../hooks/use-date"
import { useEventPermissions } from "../../../../hooks/use-resource-permissions"
import { EVENTS_PATH } from "../../common/constants"
import { RetryEventsPrompt } from "../../common/retry-events-prompt"

export const EventGeneralSection = ({
  event,
}: {
  event: HttpTypes.AdminFailedEventDetail
}) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const navigate = useNavigate()
  const { getFullDate } = useDate()
  const { canUpdate: canRetry, canDelete: canDiscard } = useEventPermissions()
  const [isRetryOpen, setIsRetryOpen] = useState(false)
  const { mutateAsync: discard } = useDiscardFailedEvents()

  // The event leaves the failed ones, so this page has nothing left to show.
  const leave = () => navigate(EVENTS_PATH, { replace: true })

  const handleDiscard = async () => {
    const confirmed = await prompt({
      title: t("events.discard.title", { count: 1 }),
      description: t("events.discard.description", { count: 1 }),
      confirmText: t("events.actions.discard"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) {
      return
    }

    await discard([event.id], {
      onSuccess: () => {
        toast.success(t("events.discard.success", { count: 1 }))
        leave()
      },
      onError: (e) => {
        toast.error(e.message)
      },
    })
  }

  const date = (value: string) =>
    getFullDate({ date: value, includeTime: true })

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading className="truncate">{event.name}</Heading>
        <div className="flex shrink-0 items-center gap-x-2">
          <StatusBadge color="red">{t("events.status.failed")}</StatusBadge>
          {canRetry && (
            <Button
              size="small"
              variant="secondary"
              disabled={!event.can_retry}
              onClick={() => setIsRetryOpen(true)}
            >
              <ArrowPath className="text-ui-fg-subtle" />
              {t("events.actions.retry")}
            </Button>
          )}
          {canDiscard && (
            <ActionMenu
              groups={[
                {
                  actions: [
                    {
                      icon: <Trash />,
                      label: t("events.actions.discard"),
                      onClick: handleDiscard,
                    },
                  ],
                },
              ]}
            />
          )}
        </div>
      </div>
      {!event.can_retry && (
        <div className="px-6 py-4">
          <InlineTip
            variant="warning"
            label={t("events.detail.cantRetry.label")}
          >
            {event.missing_subscriber_ids.length
              ? t("events.detail.cantRetry.missing", {
                  count: event.missing_subscriber_ids.length,
                  ids: event.missing_subscriber_ids.join(", "),
                })
              : t("events.detail.cantRetry.noSubscriber")}
          </InlineTip>
        </div>
      )}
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
        title={t("events.fields.failedAt")}
        value={date(event.failed_at)}
      />
      <SectionRow
        title={t("events.fields.attempts")}
        value={t("events.attemptsOf", {
          attempts: event.attempts,
          max: event.max_attempts,
        })}
      />
      <SectionRow
        title={t("events.fields.orderingKey")}
        value={event.ordering_key}
      />
      <SectionRow
        title={t("events.fields.keptUntil")}
        value={date(event.expires_at)}
      />
      {isRetryOpen && (
        <RetryEventsPrompt
          selection={{ filters: { id: [event.id] } }}
          onClose={() => setIsRetryOpen(false)}
          onRetried={leave}
        />
      )}
    </Container>
  )
}
