import { HttpTypes } from "@medusajs/types"
import { Container, Copy, Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import { SectionRow } from "../../../../../components/common/section"
import { useDate } from "../../../../../hooks/use-date"
import { formatFileSize } from "../../../../../lib/format-file-size"
import { AssetProviderBadge } from "../../../common/components/asset-provider-badge"

type AssetDetailsSectionProps = {
  asset: HttpTypes.AdminAsset
  activeProviderId: string
}

export const AssetDetailsSection = ({
  asset,
  activeProviderId,
}: AssetDetailsSectionProps) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("general.details")}</Heading>
      </div>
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
