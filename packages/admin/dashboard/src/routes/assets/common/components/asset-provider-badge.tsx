import { HttpTypes } from "@medusajs/types"
import { Badge, Tooltip } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { isStoredByAnotherProvider } from "../utils"

type AssetProviderBadgeProps = {
  asset: HttpTypes.AdminAsset
  activeProviderId: string
}

export const AssetProviderBadge = ({
  asset,
  activeProviderId,
}: AssetProviderBadgeProps) => {
  const { t } = useTranslation()

  if (!isStoredByAnotherProvider(asset, activeProviderId)) {
    return null
  }

  return (
    <Tooltip
      content={t("assets.otherProvider.tooltip", {
        provider: asset.provider_id,
      })}
    >
      <Badge size="2xsmall" color="orange" className="shrink-0">
        {t("assets.otherProvider.badge")}
      </Badge>
    </Tooltip>
  )
}
