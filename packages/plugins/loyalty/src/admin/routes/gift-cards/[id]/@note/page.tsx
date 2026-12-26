import { zodResolver } from "@hookform/resolvers/zod"
import { Button, Heading, Textarea, toast } from "@medusajs/ui"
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

const Note = () => {
  const { t } = useTranslation()
  const { id } = useParams()
  const {
    gift_card: giftCard,
    isPending,
    isError,
    error,
  } = useGiftCard(id!, {})

  if (isError) {
    throw error
  }

  const isReady = !isPending && !!giftCard

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("giftCards.note.edit")}</Heading>
        </RouteDrawer.Title>

        <RouteDrawer.Description asChild>
          <span className="sr-only">{t("giftCards.note.description")}</span>
        </RouteDrawer.Description>
      </RouteDrawer.Header>

      {isReady && <GiftCardNoteForm giftCard={giftCard} />}
    </RouteDrawer>
  )
}

interface GiftCardNoteFormProps {
  giftCard: AdminGiftCard
}

const GiftCardNoteForm = ({ giftCard }: GiftCardNoteFormProps) => {
  const { t } = useTranslation()
  const form = useForm<z.infer<typeof schema>>({
    defaultValues: {
      note: giftCard.note ?? "",
    },
    resolver: zodResolver(schema),
  })

  const { mutateAsync, isPending } = useUpdateGiftCard(giftCard.id)
  const { handleSuccess } = useRouteModal()

  const onSubmit = form.handleSubmit(async (data) => {
    await mutateAsync(
      { note: data.note },
      {
        onSuccess: () => handleSuccess(),
        onError: (error) => toast.error(error.message),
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
          <Form.Field
            control={form.control}
            name="note"
            render={({ field }) => (
              <Form.Item>
                <Form.Label>{t("fields.note")}</Form.Label>
                <Form.Control>
                  <Textarea {...field} />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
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
  note: z.string().optional(),
})

export const handle = {
  permissions: ["gift_card:read", "gift_card:update"],
}

export default Note
