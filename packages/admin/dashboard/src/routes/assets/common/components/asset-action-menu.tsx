import { Link, PencilSquare, Trash } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { toast } from "@medusajs/ui"
import copy from "copy-to-clipboard"
import { useTranslation } from "react-i18next"

import {
  ActionGroup,
  ActionMenu,
} from "../../../../components/common/action-menu"
import { useResourcePermissions } from "../../../../hooks/use-resource-permissions"
import { useDeleteAssetAction } from "../hooks/use-delete-asset-action"
import { isStoredByAnotherProvider } from "../utils"

type AssetActionMenuProps = {
  asset: HttpTypes.AdminAsset
  activeProviderId: string
  editTo: string
  onDeleted?: () => void
}

export const AssetActionMenu = ({
  asset,
  activeProviderId,
  editTo,
  onDeleted,
}: AssetActionMenuProps) => {
  const { t } = useTranslation()
  const { canUpdate, canDelete } = useResourcePermissions("file")
  const handleDelete = useDeleteAssetAction({ asset, onDeleted })

  // The file's provider isn't configured anymore, so the asset is read-only until it's enabled again.
  const isOldStorage = isStoredByAnotherProvider(asset, activeProviderId)
  const oldStorageTooltip = t("assets.otherProvider.tooltip", {
    provider: asset.provider_id,
  })

  const handleCopyUrl = () => {
    copy(asset.url)
    toast.success(t("assets.copyUrl.successToast"))
  }

  const groups: ActionGroup[] = [
    {
      actions: [
        ...(canUpdate
          ? [
              {
                icon: <PencilSquare />,
                label: t("actions.edit"),
                to: editTo,
                disabled: isOldStorage,
                disabledTooltip: oldStorageTooltip,
              },
            ]
          : []),
        {
          icon: <Link />,
          label: t("assets.copyUrl.action"),
          onClick: handleCopyUrl,
        },
      ],
    },
    ...(canDelete
      ? [
          {
            actions: [
              {
                icon: <Trash />,
                label: t("actions.delete"),
                onClick: handleDelete,
                disabled: isOldStorage,
                disabledTooltip: oldStorageTooltip,
              },
            ],
          },
        ]
      : []),
  ]

  return <ActionMenu groups={groups} />
}
