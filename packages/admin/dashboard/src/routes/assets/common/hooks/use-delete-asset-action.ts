import { HttpTypes } from "@medusajs/types"
import { toast, usePrompt } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useDeleteAsset } from "../../../../hooks/api/assets"

type UseDeleteAssetActionProps = {
  asset: Pick<HttpTypes.AdminAsset, "id" | "file_id" | "filename">
  onDeleted?: () => void
}

export const useDeleteAssetAction = ({
  asset,
  onDeleted,
}: UseDeleteAssetActionProps) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { mutateAsync } = useDeleteAsset(asset)

  return async () => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: t("assets.delete.confirmation", {
        filename: asset.filename,
      }),
      confirmText: t("actions.delete"),
      cancelText: t("actions.cancel"),
    })

    if (!confirmed) {
      return
    }

    try {
      await mutateAsync()
    } catch (error) {
      // The API rejects deleting an asset that is in use, and its message says so.
      toast.error((error as Error).message)
      return
    }

    toast.success(t("assets.delete.successToast", { filename: asset.filename }))
    onDeleted?.()
  }
}
