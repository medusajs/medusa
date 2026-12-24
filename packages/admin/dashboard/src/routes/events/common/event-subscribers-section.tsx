import { HttpTypes } from "@medusajs/types"
import { Badge, Container, Heading, StatusBadge, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { useEventPayloadPermissions } from "../../../hooks/use-resource-permissions"

type EventSubscriberRun =
  HttpTypes.AdminFailedEventSubscriber | HttpTypes.AdminDeliveredEventSubscriber

const STATUS_COLORS: Record<
  EventSubscriberRun["status"],
  "green" | "red" | "grey"
> = {
  succeeded: "green",
  failed: "red",
  unfinished: "grey",
  not_run: "grey",
}

export const EventSubscribersSection = ({
  event,
}: {
  event: HttpTypes.AdminFailedEventDetail | HttpTypes.AdminDeliveredEventDetail
}) => {
  const { t } = useTranslation()
  const { canRead: canReadStacks } = useEventPayloadPermissions()
  const isDelivered = "delivered_at" in event

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("events.tabs.subscribers")}</Heading>
        {!canReadStacks && event.errors.length > 0 && (
          <Text size="small" className="text-ui-fg-subtle">
            {t("events.detail.stacksHidden")}
          </Text>
        )}
      </div>
      {/* No subscriber's own error is known, such as when none was registered. */}
      {!isDelivered && !event.errors.length && event.last_error && (
        <div className="px-6 py-4">
          <ErrorBlock text={event.last_error} />
        </div>
      )}
      {event.subscribers.map((subscriber, index) => (
        <EventSubscriber
          key={`${subscriber.id}-${index}`}
          subscriber={subscriber}
          isDelivered={isDelivered}
        />
      ))}
      {!event.subscribers.length && (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("events.detail.noSubscribers")}
          </Text>
        </div>
      )}
    </Container>
  )
}

const EventSubscriber = ({
  subscriber: { id, status, registered, source, error },
  isDelivered,
}: {
  subscriber: EventSubscriberRun
  isDelivered: boolean
}) => {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-y-3 px-6 py-4">
      <div className="flex items-start justify-between gap-x-4">
        <div className="min-w-0">
          <div className="flex items-center gap-x-2">
            <Text
              size="small"
              leading="compact"
              weight="plus"
              className="truncate"
            >
              {id ?? t("events.unnamedSubscriber")}
            </Text>
            {/* One without an ID can't be told apart from the others. */}
            {!registered && id !== null && (
              <Badge size="2xsmall" color="orange" className="shrink-0">
                {t("events.notRegistered")}
              </Badge>
            )}
          </div>
          <Text size="small" className="text-ui-fg-subtle break-words">
            {source ??
              (!registered && id !== null
                ? t("events.detail.notRegisteredHint")
                : null)}
          </Text>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-y-1">
          <StatusBadge color={STATUS_COLORS[status]}>
            {t(`events.detail.subscriberStatus.${status}`)}
          </StatusBadge>
          {/* An unnamed one runs again after a restart, under a new ID. */}
          {!isDelivered && status === "succeeded" && id !== null && (
            <Text size="xsmall" className="text-ui-fg-muted">
              {t("events.detail.wontRunAgain")}
            </Text>
          )}
        </div>
      </div>
      {error && status === "succeeded" && (
        <Text size="xsmall" className="text-ui-fg-muted">
          {t("events.detail.failedBefore")}
        </Text>
      )}
      {error && <ErrorBlock text={error.stack ?? error.message} />}
    </div>
  )
}

const ErrorBlock = ({ text }: { text: string }) => (
  <pre
    dir="ltr"
    tabIndex={0}
    className="bg-ui-bg-subtle txt-compact-xsmall text-ui-fg-subtle shadow-borders-base max-h-60 overflow-auto rounded-md p-3 font-mono break-words whitespace-pre-wrap"
  >
    {text}
  </pre>
)
