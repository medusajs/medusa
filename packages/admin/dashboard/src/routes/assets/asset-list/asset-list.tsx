import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"

import { LayoutComposer } from "../../../components/layout-composer"
import { AssetListTable } from "./components/asset-list-table"

export const AssetList = () => {
  return (
    <LayoutComposer
      widgetsZonePrefix="asset.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      sections={{
        main: (
          <LayoutComposer.Entry id="AssetListTable">
            <AssetListTable />
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}
