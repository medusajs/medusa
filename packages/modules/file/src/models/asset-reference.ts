import { model } from "@medusajs/framework/utils"
import Asset from "./asset"

const AssetReference = model
  .define("asset_reference", {
    id: model.id({ prefix: "assetref" }).primaryKey(),
    asset: model.belongsTo(() => Asset, { mappedBy: "references" }),
    // The snake-case name of the data model that uses the asset, such as `product_image`.
    reference: model.text(),
    // The ID of the record that uses the asset.
    reference_id: model.text(),
  })
  .indexes([
    {
      name: "IDX_asset_reference_asset_id_reference_reference_id_unique",
      on: ["asset_id", "reference", "reference_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_asset_reference_reference_reference_id",
      on: ["reference", "reference_id"],
      unique: false,
      where: "deleted_at IS NULL",
    },
  ])

export default AssetReference
