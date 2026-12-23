import { model } from "@medusajs/framework/utils"
import ProductVariant from "./product-variant"
import ProductImage from "./product-image"

/**
 * @since 2.11.2
 */
const ProductVariantProductImage = model
  .define("ProductVariantProductImage", {
    id: model.id({ prefix: "pvpi" }).primaryKey(),
    variant: model.belongsTo(() => ProductVariant, {
      mappedBy: "images",
    }),
    image: model.belongsTo(() => ProductImage, {
      mappedBy: "variants",
    }),
  })
  .indexes([
    {
      name: "IDX_product_variant_product_image_variant_id_image_id_unique",
      on: ["variant_id", "image_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default ProductVariantProductImage
