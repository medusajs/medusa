import { zodResolver } from "@hookform/resolvers/zod"
import { DocumentText } from "@medusajs/icons"
import {
  Button,
  Checkbox,
  clx,
  CommandBar,
  Heading,
  Text,
  toast,
} from "@medusajs/ui"
import { useState } from "react"
import { useFieldArray, useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"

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

const FileSchema = z.object({
  id: z.string(),
  url: z.string(),
  file: z.instanceof(File),
})

const AssetCreateSchema = z.object({
  files: z.array(FileSchema).min(1),
})

export const AssetCreateForm = () => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const [selection, setSelection] = useState<string[]>([])

  const form = useForm<z.infer<typeof AssetCreateSchema>>({
    defaultValues: { files: [] },
    resolver: zodResolver(AssetCreateSchema),
  })
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "files",
    keyName: "field_id",
  })

  const { mutateAsync, isPending } = useCreateAssets()

  const handleSelected = (
    files: FileType[],
    rejectedFiles: RejectedFile[] = []
  ) => {
    form.clearErrors("files")
    append(files)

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

  const handleSelectionChange = (id: string, selected: boolean) => {
    setSelection((prev) =>
      selected ? [...prev, id] : prev.filter((selectedId) => selectedId !== id)
    )
  }

  const handleRemove = () => {
    remove(selection.map((id) => fields.findIndex((field) => field.id === id)))
    setSelection([])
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
        <RouteFocusModal.Body className="flex flex-col overflow-hidden">
          <div className="flex size-full flex-col-reverse lg:grid lg:grid-cols-[1fr_560px]">
            <div className="bg-ui-bg-subtle size-full overflow-auto">
              <ul className="grid h-fit auto-rows-auto grid-cols-2 gap-6 p-6 sm:grid-cols-4">
                {fields.map(({ field_id, id, url, file }) => (
                  <FileGridItem
                    key={field_id}
                    url={url}
                    file={file}
                    checked={selection.includes(id)}
                    onCheckedChange={(checked) =>
                      handleSelectionChange(id, checked)
                    }
                  />
                ))}
              </ul>
            </div>
            <div className="bg-ui-bg-base flex flex-col gap-y-4 overflow-auto border-b px-6 py-4 lg:border-b-0 lg:border-l">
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
            </div>
          </div>
        </RouteFocusModal.Body>
        <CommandBar open={!!selection.length}>
          <CommandBar.Bar>
            <CommandBar.Value>
              {t("general.countSelected", { count: selection.length })}
            </CommandBar.Value>
            <CommandBar.Seperator />
            <CommandBar.Command
              action={handleRemove}
              label={t("actions.remove")}
              shortcut="r"
            />
          </CommandBar.Bar>
        </CommandBar>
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

type FileGridItemProps = {
  url: string
  file: File
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

const FileGridItem = ({
  url,
  file,
  checked,
  onCheckedChange,
}: FileGridItemProps) => {
  return (
    <li className="bg-ui-bg-subtle-hover shadow-elevation-card-rest hover:shadow-elevation-card-hover group relative aspect-square overflow-hidden rounded-lg">
      {file.type.startsWith("image/") ? (
        <img
          src={url}
          alt={file.name}
          className="size-full object-cover object-center"
        />
      ) : (
        <div className="text-ui-fg-subtle flex size-full flex-col items-center justify-center gap-y-2 p-4">
          <DocumentText />
          <Text size="small" className="w-full truncate text-center">
            {file.name}
          </Text>
        </div>
      )}
      <div
        className={clx(
          "transition-fg absolute top-2 right-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
          { "opacity-100": checked }
        )}
      >
        <Checkbox
          aria-label={file.name}
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(value === true)}
        />
      </div>
    </li>
  )
}
