import { HttpTypes } from "@medusajs/types"

export const ASSET_PAGE_SIZE = 20

export const ASSET_QUERY_KEYS = ["q", "order", "offset"] as const

/**
 * Builds the list query from the URL's search params. The loader and the table
 * both use it, so that the table finds the loader's result in the cache.
 */
export const buildAssetListParams = (
  raw: Partial<Record<(typeof ASSET_QUERY_KEYS)[number], string | null>>
): HttpTypes.AdminAssetListParams => ({
  limit: ASSET_PAGE_SIZE,
  offset: Number(raw.offset) || 0,
  order: raw.order || "-created_at",
  q: raw.q || undefined,
})
