import { ModuleJoinerConfig } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/**
 * Read-only link between product images and the polymorphic `asset_reference` table, joining
 * `ProductImage.id <-> AssetReference.reference_id`. It exposes:
 *
 * - The `asset` graph field on `ProductImage`, allowing the `fields=images.asset.*` query on
 *   products. It isn't a list, as the product workflows make an image reference at most one asset.
 * - The `product_image` graph field on `AssetReference`, which is only set if the
 *   reference's `reference` is `product_image`.
 */
export const ProductImageAssetReference: ModuleJoinerConfig = {
  isLink: true,
  isReadOnlyLink: true,
  extends: [
    {
      serviceName: Modules.PRODUCT,
      entity: "ProductImage",
      fieldAlias: {
        asset: {
          path: "asset_reference.asset",
        },
      },
      relationship: {
        serviceName: Modules.FILE,
        entity: "AssetReference",
        primaryKey: "reference_id",
        foreignKey: "id",
        alias: "asset_reference",
      },
    },
    {
      serviceName: Modules.FILE,
      entity: "AssetReference",
      relationship: {
        serviceName: Modules.PRODUCT,
        entity: "ProductImage",
        primaryKey: "id",
        foreignKey: "reference_id",
        alias: "product_image",
        args: {
          methodSuffix: "ProductImages",
        },
      },
    },
  ],
}
