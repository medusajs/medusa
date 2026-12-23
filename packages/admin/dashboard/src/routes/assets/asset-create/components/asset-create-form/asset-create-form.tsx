import { zodResolver } from "@hookform/resolvers/zod"
import { Trash } from "@medusajs/icons"
import { Button, Heading, Text, toast } from "@medusajs/ui"
import { useFieldArray, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { FilePreview } from "../../../../../components/common/file-preview"
import {
  FileType,
  FileUpload,
  RejectedFile,
} from "../../../../../components/common/file-upload"
import { Form } from "../../../../../components/common/form"
import {
  RouteFocusModal,
  useRouteModal,
} from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useCreateAssets } from "../../../../../hooks/api/assets"
import { formatFileSize } from "../../../../../lib/format-file-size"

const AssetCreateSchema = z.object({
  files: z.array(z.object({ file: z.instanceof(File) })).min(1),
})

export const AssetCreateForm = () => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()

  const form = useForm<z.infer<typeof AssetCreateSchema>>({
    defaultValues: { files: [] },
    resolver: zodResolver(AssetCreateSchema),
  })
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "files",
  })

  const { mutateAsync, isPending } = useCreateAssets()

  const handleSelected = (
    files: FileType[],
    rejectedFiles: RejectedFile[] = []
  ) => {
    form.clearErrors("files")
    append(files.map(({ file }) => ({ file })))

    if (rejectedFiles.length) {
      form.setError("files", {
        type: "file_too_large",
        message: t("products.media.fileTooLarge", {
          name: rejectedFiles.map(({ file }) => file.name).join(", "),
          size: formatFileSize(__MAX_UPLOAD_FILE_SIZE__ ?? 1024 * 1024),
        }),
      })
    }
  }

  const handleSubmit = form.handleSubmit(async ({ files }) => {
    await mutateAsync(
      { files: files.map(({ file }) => file) },
      {
        onSuccess: ({ files: uploaded }) => {
          toast.success(
            t("assets.create.successToast", { count: uploaded.length })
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
    <RouteFocusModal.Form form={form}>
      <KeyboundForm
        className="flex size-full flex-col overflow-hidden"
        onSubmit={handleSubmit}
      >
        <RouteFocusModal.Header />
        <RouteFocusModal.Body className="flex flex-1 justify-center overflow-auto px-6 py-16">
          <div className="flex w-full max-w-[720px] flex-col gap-y-8">
            <div className="flex flex-col gap-y-1">
              <RouteFocusModal.Title asChild>
                <Heading>{t("assets.create.header")}</Heading>
              </RouteFocusModal.Title>
              <RouteFocusModal.Description asChild>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("assets.create.subtitle")}
                </Text>
              </RouteFocusModal.Description>
            </div>
            <Form.Field
              control={form.control}
              name="files"
              render={() => (
                <Form.Item>
                  <Form.Control>
                    <FileUpload
                      label={t("assets.create.uploadLabel")}
                      hint={t("assets.create.uploadHint")}
                      hasError={!!form.formState.errors.files}
                      formats={[]}
                      onUploaded={handleSelected}
                    />
                  </Form.Control>
                  <Form.ErrorMessage />
                </Form.Item>
              )}
            />
            {fields.length > 0 && (
              <ul className="flex flex-col gap-y-2">
                {fields.map(({ id, file }, index) => (
                  <li key={id}>
                    <FilePreview
                      filename={file.name}
                      actions={[
                        {
                          actions: [
                            {
                              icon: <Trash />,
                              label: t("actions.remove"),
                              onClick: () => remove(index),
                            },
                          ],
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </RouteFocusModal.Body>
        <RouteFocusModal.Footer>
          <div className="flex items-center justify-end gap-2">
            <RouteFocusModal.Close asChild>
              <Button size="small" variant="secondary" type="button">
                {t("actions.cancel")}
              </Button>
            </RouteFocusModal.Close>
            <Button
              size="small"
              type="submit"
              isLoading={isPending}
              disabled={!fields.length}
            >
              {t("assets.create.action")}
            </Button>
          </div>
        </RouteFocusModal.Footer>
      </KeyboundForm>
    </RouteFocusModal.Form>
  )
}
