import { HttpTypes } from "@medusajs/types"

/**
 * Whether the asset is stored by a provider that is no longer configured. It
 * can't be edited or deleted from the dashboard.
 */
export const isStoredByAnotherProvider = (
  asset: Pick<HttpTypes.AdminAsset, "provider_id">,
  activeProviderId: string
): boolean => asset.provider_id !== activeProviderId

export const isPublicImage = (
  asset: Pick<HttpTypes.AdminAsset, "access" | "mime_type">
): boolean => asset.access === "public" && asset.mime_type.startsWith("image/")
