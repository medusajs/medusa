import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { useLoaderData, useParams } from "react-router-dom"

import { SingleColumnPageSkeleton } from "../../../components/common/skeleton"
import {
  LayoutComposer,
  detailPageDefaultEntries,
} from "../../../components/layout-composer"
import { useAsset } from "../../../hooks/api/assets"
import { AssetGeneralSection } from "./components/asset-general-section"
import { AssetUsageSection } from "./components/asset-usage-section"
import { assetLoader } from "./loader"

export const AssetDetail = () => {
  const { id } = useParams()

  const initialData = useLoaderData() as Awaited<ReturnType<typeof assetLoader>>

  const { asset, active_provider_id, isError, error } = useAsset(
    id!,
    undefined,
    { initialData }
  )

  // Deleting the asset refetches it before the page navigates away. Its 404 is ignored, as the asset is
  // still loaded.
  if (isError && !asset) {
    throw error
  }

  if (!asset || !active_provider_id) {
    return <SingleColumnPageSkeleton showJSON showMetadata sections={2} />
  }

  return (
    <LayoutComposer
      widgetsZonePrefix="asset.details"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      data={asset}
      sections={{
        main: (
          <>
            <LayoutComposer.Entry id="AssetGeneralSection">
              <AssetGeneralSection
                asset={asset}
                activeProviderId={active_provider_id}
              />
            </LayoutComposer.Entry>
            <LayoutComposer.Entry id="AssetUsageSection">
              <AssetUsageSection asset={asset} />
            </LayoutComposer.Entry>
            {detailPageDefaultEntries(asset)}
          </>
        ),
      }}
    />
  )
}
