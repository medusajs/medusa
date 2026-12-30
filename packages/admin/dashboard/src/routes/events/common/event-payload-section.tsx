import { Eye, EyeSlash } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useRevealEventPayload } from "../../../hooks/api/events"
import {
  AUDIT_MODULE_KEY,
  useIsModuleInstalled,
} from "../../../hooks/api/modules"
import { useEventPayloadPermissions } from "../../../hooks/use-resource-permissions"

export const EventPayloadSection = ({
  event,
}: {
  event: HttpTypes.AdminFailedEventDetail | HttpTypes.AdminDeliveredEventDetail
}) => {
  const { t } = useTranslation()
  const { canRead: canReveal } = useEventPayloadPermissions()
  const { isInstalled: isAudited } = useIsModuleInstalled(AUDIT_MODULE_KEY)
  const [payload, setPayload] =
    useState<HttpTypes.AdminFailedEventPayload | null>(null)
  const { mutateAsync, isPending } = useRevealEventPayload(
    event.id,
    "delivered_at" in event ? "delivered" : "failed"
  )

  const handleReveal = async () => {
    await mutateAsync(undefined, {
      onSuccess: ({ payload: revealed }) => setPayload(revealed),
      onError: (e) => {
        toast.error(e.message)
      },
    })
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <div>
          <Heading level="h2">{t("events.payload.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {payload
              ? t("events.payload.revealed")
              : !canReveal
                ? t("events.payload.forbidden")
                : isAudited
                  ? t("events.payload.hiddenAudited")
                  : t("events.payload.hidden")}
          </Text>
        </div>
        {canReveal && (
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            isLoading={isPending}
            onClick={payload ? () => setPayload(null) : handleReveal}
          >
            {payload ? <EyeSlash /> : <Eye />}
            {payload
              ? t("events.payload.hideAction")
              : t("events.payload.revealAction")}
          </Button>
        )}
      </div>
      <JsonBlock value={payload ? payload.data : event.data} />
      {payload?.metadata && (
        <div>
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className="px-6 pt-4"
          >
            {t("fields.metadata")}
          </Text>
          <JsonBlock value={payload.metadata} />
        </div>
      )}
    </Container>
  )
}

const JsonBlock = ({ value }: { value: unknown }) => (
  <div className="px-6 py-4">
    <pre
      dir="ltr"
      tabIndex={0}
      className="bg-ui-bg-subtle txt-compact-xsmall text-ui-fg-subtle shadow-borders-base max-h-96 overflow-auto rounded-md p-3 font-mono break-words whitespace-pre-wrap"
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
)
