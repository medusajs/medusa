import { HttpTypes } from "@medusajs/types"
import { Container, Copy, Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { SectionRow } from "../../../../../components/common/section"
import { useDate } from "../../../../../hooks/use-date"
import { formatFileSize } from "../../../../../lib/format-file-size"
import { AssetActionMenu } from "../../../common/components/asset-action-menu"
import { AssetProviderBadge } from "../../../common/components/asset-provider-badge"
import { isPublicImage } from "../../../common/utils"

type AssetGeneralSectionProps = {
  asset: HttpTypes.AdminAsset
  activeProviderId: string
}

export const AssetGeneralSection = ({
  asset,
  activeProviderId,
}: AssetGeneralSectionProps) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const navigate = useNavigate()

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading className="truncate">{asset.filename}</Heading>
        <AssetActionMenu
          asset={asset}
          activeProviderId={activeProviderId}
          editTo="edit"
          onDeleted={() => navigate("/settings/files", { replace: true })}
        />
      </div>
      {isPublicImage(asset) && (
        <div className="bg-ui-bg-subtle flex justify-center px-6 py-4">
          <img
            src={asset.url}
            alt={asset.alt_text ?? ""}
            className="max-h-80 max-w-full rounded-md object-contain"
          />
        </div>
      )}
      <SectionRow title={t("assets.fields.altText")} value={asset.alt_text} />
      <SectionRow title={t("fields.type")} value={asset.mime_type} />
      <SectionRow
        title={t("assets.fields.size")}
        value={formatFileSize(asset.size)}
      />
      <SectionRow
        title={t("assets.fields.access")}
        value={t(`assets.access.${asset.access}`)}
      />
      <SectionRow
        title={t("fields.provider")}
        value={
          <div className="flex flex-wrap items-center gap-2">
            <span>{asset.provider_id}</span>
            <AssetProviderBadge
              asset={asset}
              activeProviderId={activeProviderId}
            />
          </div>
        }
      />
      <SectionRow
        title={t("assets.fields.url")}
        value={
          <div className="flex min-w-0 items-center gap-x-1">
            <span className="truncate">{asset.url}</span>
            <Copy content={asset.url} className="text-ui-fg-muted" />
          </div>
        }
      />
      <SectionRow
        title={t("fields.createdAt")}
        value={getFullDate({ date: asset.created_at, includeTime: true })}
      />
    </Container>
  )
}
