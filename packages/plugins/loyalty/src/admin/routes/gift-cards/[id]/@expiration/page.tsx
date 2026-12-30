import { zodResolver } from "@hookform/resolvers/zod"
import {
  Button,
  clx,
  DatePicker,
  Heading,
  RadioGroup,
  toast,
} from "@medusajs/ui"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { useParams } from "react-router-dom"
import { z } from "@medusajs/framework/zod"
import { useTranslation } from "react-i18next"
import { AdminGiftCard } from "../../../../../types"
import { Form } from "../../../../components/form"
import { KeyboundForm } from "../../../../components/keybound-form"
import { RouteDrawer, useRouteModal } from "../../../../components/modals"
import {
  useGiftCard,
  useUpdateGiftCard,
} from "../../../../hooks/api/gift-cards"

const GiftCardExpiration = () => {
  const { t } = useTranslation()
  const { id } = useParams()
  const { gift_card: giftCard, isPending, isError, error } = useGiftCard(id!)

  if (isError) {
    throw error
  }

  const isReady = !isPending && !!giftCard

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("giftCards.expiration.edit")}</Heading>
        </RouteDrawer.Title>

        <RouteDrawer.Description asChild>
          <span className="sr-only">
            {t("giftCards.expiration.description")}
          </span>
        </RouteDrawer.Description>
      </RouteDrawer.Header>

      {isReady && <GiftCardExpirationForm giftCard={giftCard} />}
    </RouteDrawer>
  )
}

interface GiftCardExpirationFormProps {
  giftCard: AdminGiftCard
}

const GiftCardExpirationForm = ({ giftCard }: GiftCardExpirationFormProps) => {
  const { t } = useTranslation()
  const form = useForm<z.infer<typeof schema>>({
    defaultValues: {
      expires_at: giftCard.expires_at ? new Date(giftCard.expires_at) : null,
    },
    resolver: zodResolver(schema),
  })

  const { mutateAsync, isPending } = useUpdateGiftCard(giftCard.id)
  const { handleSuccess } = useRouteModal()
  const [isSettingExpiration, setIsSettingExpiration] = useState(
    !!giftCard.expires_at
  )

  const onSubmit = form.handleSubmit(async (data) => {
    if (isSettingExpiration && !data.expires_at) {
      form.setError("expires_at", {
        message: t("giftCards.expiration.required"),
      })
      return
    }

    await mutateAsync(
      {
        expires_at: isSettingExpiration
          ? data.expires_at!.toISOString()
          : null,
      },
      {
        onSuccess: () => {
          toast.success(t("giftCards.expiration.successToast"))
          handleSuccess()
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    )
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        className="flex flex-1 flex-col overflow-hidden"
        onSubmit={onSubmit}
      >
        <RouteDrawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
          <RadioGroup
            className="flex flex-col gap-y-3"
            value={isSettingExpiration.toString()}
            onValueChange={(value) => setIsSettingExpiration(value === "true")}
          >
            <RadioGroup.ChoiceBox
              value={"false"}
              description={""}
              label={t("giftCards.expiration.none")}
              className={clx("basis-1/2")}
            />

            <RadioGroup.ChoiceBox
              value={"true"}
              label={t("giftCards.expiration.set")}
              description={""}
              className={clx("basis-1/2")}
            />
          </RadioGroup>

          {isSettingExpiration && (
            <Form.Field
              control={form.control}
              name="expires_at"
              render={({ field }) => {
                return (
                  <Form.Item>
                    <Form.Label>{t("giftCards.expiration.label")}</Form.Label>

                    <Form.Control>
                      <DatePicker
                        granularity="minute"
                        hourCycle={12}
                        shouldCloseOnSelect={false}
                        {...field}
                      />
                    </Form.Control>

                    <Form.ErrorMessage />
                  </Form.Item>
                )
              }}
            />
          )}
        </RouteDrawer.Body>

        <RouteDrawer.Footer>
          <div className="flex justify-end gap-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}

const schema = z.object({
  expires_at: z.date().nullish(),
})

export const handle = {
  permissions: ["gift_card:read", "gift_card:update"],
}

export default GiftCardExpiration
