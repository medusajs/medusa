import { DocumentText } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { isPublicImage } from "../utils"

type AssetPreviewProps = {
  asset: Pick<HttpTypes.AdminAsset, "url" | "access" | "mime_type" | "alt_text">
}

export const AssetPreview = ({ asset }: AssetPreviewProps) => {
  return (
    <div className="border-ui-border-base bg-ui-bg-component flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-sm border">
      {isPublicImage(asset) ? (
        <img
          src={asset.url}
          alt={asset.alt_text ?? ""}
          loading="lazy"
          className="size-full object-cover object-center"
        />
      ) : (
        <DocumentText className="text-ui-fg-subtle" />
      )}
    </div>
  )
}
