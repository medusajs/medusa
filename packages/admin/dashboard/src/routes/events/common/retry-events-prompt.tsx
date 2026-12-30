import { HttpTypes } from "@medusajs/types"
import { Button, InlineTip, Prompt, Text, toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import {
  useRetryFailedEvents,
  useRetryFailedEventsPreview,
} from "../../../hooks/api/events"

type RetryEventsPromptProps = {
  /**
   * The failed events to retry.
   */
  selection: HttpTypes.AdminRetryFailedEvents
  onClose: () => void
  onRetried?: () => void
}

/**
 * Asks before failed events are retried, and tells which can't be: retrying an
 * event whose subscriber is gone would drop it.
 */
export const RetryEventsPrompt = ({
  selection,
  onClose,
  onRetried,
}: RetryEventsPromptProps) => {
  const { t } = useTranslation()
  const {
    count = 0,
    retryable_count: retryable = 0,
    missing_subscriber_ids: missing = [],
    dropped_subscriber_ids: dropped = [],
    unverified_count: unverified = 0,
    isFetching,
    error,
  } = useRetryFailedEventsPreview(selection)
  const { mutateAsync, isPending } = useRetryFailedEvents()

  const skipped = count - retryable

  const handleRetry = async () => {
    await mutateAsync(selection, {
      onSuccess: ({ retried_count, skipped_count, error: reason }) => {
        if (retried_count) {
          toast.success(t("events.retry.success", { count: retried_count }))
        }
        if (skipped_count) {
          toast.warning(t("events.retry.skipped", { count: skipped_count }), {
            description: reason ?? undefined,
          })
        }
        onClose()
        onRetried?.()
      },
      onError: (e) => {
        toast.error(e.message)
      },
    })
  }

  return (
    <Prompt open onOpenChange={(open) => !open && onClose()}>
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>
            {isFetching || error
              ? t("events.retry.titleLoading")
              : !retryable
                ? t("events.retry.titleNone", { count })
                : skipped
                  ? t("events.retry.titleSome", { count, retryable })
                  : t("events.retry.title", { count })}
          </Prompt.Title>
          <Prompt.Description>
            {error
              ? error.message
              : isFetching
                ? t("events.retry.checking")
                : retryable
                  ? t("events.retry.description")
                  : count
                    ? null
                    : t("events.retry.nothing")}
          </Prompt.Description>
          {!isFetching && !error && skipped > 0 && (
            <InlineTip
              variant="warning"
              label={t("events.retry.staysLabel", { count: skipped })}
              className="mt-2"
            >
              {missing.length ? (
                <>
                  {t("events.retry.staysMissing", { count: missing.length })}
                  <SubscriberIds ids={missing} />
                </>
              ) : (
                t("events.retry.staysNoSubscriber")
              )}
            </InlineTip>
          )}
          {!isFetching && !error && dropped.length > 0 && (
            <InlineTip
              variant="warning"
              label={t("events.retry.droppedLabel")}
              className="mt-2"
            >
              {t("events.retry.dropped", { count: dropped.length })}
              <SubscriberIds ids={dropped} />
            </InlineTip>
          )}
          {!isFetching && !error && unverified > 0 && (
            <InlineTip
              variant="warning"
              label={t("events.retry.unverifiedLabel")}
              className="mt-2"
            >
              {t("events.retry.unverified", { count: unverified })}
            </InlineTip>
          )}
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel>
            {retryable || isFetching ? t("actions.cancel") : t("actions.close")}
          </Prompt.Cancel>
          {(retryable > 0 || isFetching) && (
            <Button
              size="small"
              onClick={handleRetry}
              disabled={isFetching}
              isLoading={isPending}
            >
              {isFetching
                ? t("events.actions.retry")
                : t("events.retry.confirm", { count: retryable })}
            </Button>
          )}
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  )
}

const SubscriberIds = ({ ids }: { ids: string[] }) => (
  <ul className="mt-1 list-inside list-disc">
    {ids.map((id) => (
      <li key={id} className="break-all">
        <Text as="span" size="small" weight="plus">
          {id}
        </Text>
      </li>
    ))}
  </ul>
)
