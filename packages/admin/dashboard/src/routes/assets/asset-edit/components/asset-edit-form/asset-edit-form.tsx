import { zodResolver } from "@hookform/resolvers/zod"
import { HttpTypes } from "@medusajs/types"
import { Button, Input, toast } from "@medusajs/ui"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Form } from "../../../../../components/common/form"
import { RouteDrawer, useRouteModal } from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useUpdateAsset } from "../../../../../hooks/api/assets"

type AssetEditFormProps = {
  asset: HttpTypes.AdminAsset
}

const AssetEditSchema = z.object({
  filename: z.string().trim().min(1),
  alt_text: z.string().trim(),
})

export const AssetEditForm = ({ asset }: AssetEditFormProps) => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()

  const form = useForm<z.infer<typeof AssetEditSchema>>({
    defaultValues: {
      filename: asset.filename,
      alt_text: asset.alt_text ?? "",
    },
    resolver: zodResolver(AssetEditSchema),
  })

  const { mutateAsync, isPending } = useUpdateAsset(asset.id)

  const handleSubmit = form.handleSubmit(async ({ filename, alt_text }) => {
    await mutateAsync(
      { filename, alt_text: alt_text || null },
      {
        onSuccess: ({ asset }) => {
          toast.success(
            t("assets.edit.successToast", { filename: asset.filename })
          )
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
        className="flex size-full flex-col overflow-hidden"
        onSubmit={handleSubmit}
      >
        <RouteDrawer.Body className="flex flex-1 flex-col gap-y-4 overflow-auto">
          <Form.Field
            control={form.control}
            name="filename"
            render={({ field }) => (
              <Form.Item>
                <Form.Label>{t("assets.fields.filename")}</Form.Label>
                <Form.Control>
                  <Input {...field} />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="alt_text"
            render={({ field }) => (
              <Form.Item>
                <Form.Label optional>{t("assets.fields.altText")}</Form.Label>
                <Form.Control>
                  <Input {...field} />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
        </RouteDrawer.Body>
        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button variant="secondary" size="small" type="button">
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
