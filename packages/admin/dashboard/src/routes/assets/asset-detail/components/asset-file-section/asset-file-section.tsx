import { DocumentText } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Container, Heading } from "@medusajs/ui"
import { useNavigate } from "react-router-dom"

import { AssetActionMenu } from "../../../common/components/asset-action-menu"
import { isPublicImage } from "../../../common/utils"

type AssetFileSectionProps = {
  asset: HttpTypes.AdminAsset
  activeProviderId: string
}

export const AssetFileSection = ({
  asset,
  activeProviderId,
}: AssetFileSectionProps) => {
  const navigate = useNavigate()

  return (
    <Container className="divide-y overflow-hidden p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <Heading className="truncate">{asset.filename}</Heading>
        <AssetActionMenu
          asset={asset}
          activeProviderId={activeProviderId}
          editTo="edit"
          onDeleted={() => navigate("/settings/files", { replace: true })}
        />
      </div>
      <div className="bg-ui-bg-subtle flex min-h-60 items-center justify-center p-6">
        {isPublicImage(asset) ? (
          <img
            src={asset.url}
            alt={asset.alt_text ?? ""}
            className="max-h-[480px] max-w-full rounded-md object-contain"
          />
        ) : (
          <DocumentText className="text-ui-fg-muted size-10" />
        )}
      </div>
    </Container>
  )
}
