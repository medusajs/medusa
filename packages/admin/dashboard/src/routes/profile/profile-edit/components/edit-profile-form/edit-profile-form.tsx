import { zodResolver } from "@hookform/resolvers/zod"
import { Avatar, Button, Input, Select, Text, toast } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { HttpTypes } from "@medusajs/types"
import { FileUpload } from "../../../../../components/common/file-upload"
import { Form } from "../../../../../components/common/form"
import { RouteDrawer, useRouteModal } from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useUpdateMe } from "../../../../../hooks/api/users"
import { languages } from "../../../../../i18n/languages"
import { usePermissions } from "../../../../../providers/permissions-provider/use-permissions"
import { useDocumentDirection } from "../../../../../hooks/use-document-direction"
import { sdk } from "../../../../../lib/client"

const AVATAR_FORMATS = ["image/jpeg", "image/png", "image/gif", "image/webp"]
const AVATAR_EXTENSIONS = ["JPEG", "PNG", "GIF", "WEBP"]
const AVATAR_MAX_SIZE = 5 * 1024 * 1024

type EditProfileProps = {
  user: HttpTypes.AdminUser
  // usageInsights: boolean
}

const EditProfileSchema = zod.object({
  first_name: zod.string().optional(),
  last_name: zod.string().optional(),
  language: zod.string(),
  // usage_insights: zod.boolean(),
})

export const EditProfileForm = ({ user }: EditProfileProps) => {
  const { t, i18n } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const direction = useDocumentDirection()
  const form = useForm<zod.infer<typeof EditProfileSchema>>({
    defaultValues: {
      first_name: user.first_name ?? "",
      last_name: user.last_name ?? "",
      language: i18n.language,
      // usage_insights: usageInsights,
    },
    resolver: zodResolver(EditProfileSchema),
  })

  const changeLanguage = async (code: string) => {
    await i18n.changeLanguage(code)
  }

  const sortedLanguages = languages.sort((a, b) =>
    a.display_name.localeCompare(b.display_name)
  )

  const { mutateAsync, isPending } = useUpdateMe()
  // Avatar files go through POST /admin/uploads, which requires file:create
  const canUploadAvatar = usePermissions().hasPermission("file:create")

  // undefined: unchanged, null: removed, object: new file selected
  const [avatar, setAvatar] = useState<{ file: File; url: string } | null>()
  const [isUploading, setIsUploading] = useState(false)

  useEffect(() => {
    return () => {
      if (avatar) {
        URL.revokeObjectURL(avatar.url)
      }
    }
  }, [avatar])

  const name = [user.first_name, user.last_name].filter(Boolean).join(" ")
  const fallback = (name || user.email)[0]?.toUpperCase()
  const avatarSrc =
    avatar === undefined ? user.avatar_url || undefined : avatar?.url

  const handleAvatarSelected = (
    files: { file: File; url: string }[],
    rejected?: unknown[]
  ) => {
    if (rejected?.length) {
      toast.error(t("profile.edit.avatarRejected"))
    }
    const selected = files.find((f) => AVATAR_FORMATS.includes(f.file.type))
    files.forEach((f) => f !== selected && URL.revokeObjectURL(f.url))
    if (selected) {
      setAvatar(selected)
    } else if (files.length) {
      toast.error(t("profile.edit.avatarRejected"))
    }
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    let avatar_url: string | null | undefined = undefined

    if (avatar) {
      setIsUploading(true)
      try {
        const { files } = await sdk.admin.upload.create({ files: [avatar.file] })
        avatar_url = files[0]?.url
      } catch (e) {
        toast.error(
          (e instanceof Error && e.message) || t("profile.edit.avatarFailed")
        )
        return
      } finally {
        setIsUploading(false)
      }
    } else if (avatar === null) {
      avatar_url = null
    }

    await mutateAsync(
      {
        first_name: values.first_name,
        last_name: values.last_name,
        ...(avatar_url !== undefined ? { avatar_url } : {}),
      },
      {
        onError: (error) => {
          toast.error(error.message)
          return
        },
      }
    )

    await changeLanguage(values.language)

    toast.success(t("profile.toast.edit"))
    handleSuccess()
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm onSubmit={handleSubmit} className="flex flex-1 flex-col">
        <RouteDrawer.Body>
          <div className="flex flex-col gap-y-8">
            <div className="flex flex-col gap-y-4">
              <div className="flex items-center gap-x-4">
                <Avatar
                  size="xlarge"
                  variant="rounded"
                  src={avatarSrc}
                  fallback={fallback}
                />
                <div className="flex flex-col gap-y-1">
                  <Text size="small" leading="compact" weight="plus">
                    {t("profile.edit.avatarLabel")}
                  </Text>
                  {!!avatarSrc && (
                    <Button
                      type="button"
                      size="small"
                      variant="transparent"
                      className="w-fit px-0"
                      onClick={() => setAvatar(null)}
                    >
                      {t("profile.edit.avatarRemove")}
                    </Button>
                  )}
                </div>
              </div>
              {canUploadAvatar && (
                <FileUpload
                  label={t("profile.edit.avatarUpload")}
                  hint={t("profile.edit.avatarHint", {
                    formats: AVATAR_EXTENSIONS.join(", "),
                  })}
                  multiple={false}
                  formats={AVATAR_FORMATS}
                  maxFileSize={AVATAR_MAX_SIZE}
                  onUploaded={handleAvatarSelected}
                />
              )}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Form.Field
                control={form.control}
                name="first_name"
                render={({ field }) => (
                  <Form.Item>
                    <Form.Label>{t("fields.firstName")}</Form.Label>
                    <Form.Control>
                      <Input {...field} />
                    </Form.Control>
                    <Form.ErrorMessage />
                  </Form.Item>
                )}
              />
              <Form.Field
                control={form.control}
                name="last_name"
                render={({ field }) => (
                  <Form.Item>
                    <Form.Label>{t("fields.lastName")}</Form.Label>
                    <Form.Control>
                      <Input {...field} />
                    </Form.Control>
                    <Form.ErrorMessage />
                  </Form.Item>
                )}
              />
            </div>
            <Form.Field
              control={form.control}
              name="language"
              render={({ field: { ref, ...field } }) => (
                <Form.Item className="gap-y-4">
                  <div>
                    <Form.Label>{t("profile.fields.languageLabel")}</Form.Label>
                    <Form.Hint>{t("profile.edit.languageHint")}</Form.Hint>
                  </div>
                  <div>
                    <Form.Control>
                      <Select
                        dir={direction}
                        {...field}
                        onValueChange={field.onChange}
                      >
                        <Select.Trigger ref={ref} className="py-1 text-[13px]">
                          <Select.Value
                            placeholder={t("profile.edit.languagePlaceholder")}
                          >
                            {
                              sortedLanguages.find(
                                (language) => language.code === field.value
                              )?.display_name
                            }
                          </Select.Value>
                        </Select.Trigger>
                        <Select.Content>
                          {languages.map((language) => (
                            <Select.Item
                              key={language.code}
                              value={language.code}
                            >
                              {language.display_name}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select>
                    </Form.Control>
                    <Form.ErrorMessage />
                  </div>
                </Form.Item>
              )}
            />
            {/* TODO: Do we want to implement usage insights in V2? */}
            {/* <Form.Field
              control={form.control}
              name="usage_insights"
              render={({ field: { value, onChange, ...rest } }) => (
                <Form.Item>
                  <div className="flex items-center justify-between">
                    <Form.Label>
                      {t("profile.fields.usageInsightsLabel")}
                    </Form.Label>
                    <Form.Control>
                      <Switch dir="ltr"
                        className="rtl:rotate-180"
                        {...rest}
                        checked={value}
                        onCheckedChange={onChange}
                      />
                    </Form.Control>
                  </div>
                  <Form.Hint>
                    <span>
                      <Trans
                        i18nKey="profile.edit.usageInsightsHint"
                        components={[
                          <a
                            key="hint-link"
                            className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover transition-fg underline"
                            href="https://docs.medusajs.com/resources/usage#admin-analytics"
                            target="_blank"
                            rel="noopener noreferrer"
                          />,
                        ]}
                      />
                    </span>
                  </Form.Hint>
                  <Form.ErrorMessage />
                </Form.Item>
              )}
            /> */}
          </div>
        </RouteDrawer.Body>
        <RouteDrawer.Footer>
          <div className="flex items-center gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending || isUploading}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
