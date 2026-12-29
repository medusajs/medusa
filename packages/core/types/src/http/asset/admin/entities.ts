import { FileAccessPermission } from "../../../file"
import { AdminProductImage } from "../../product"

/**
 * The asset's details. An asset is the record of a file stored through the File Module.
 */
export interface AdminAsset {
  /**
   * The asset's ID.
   */
  id: string
  /**
   * The key of the file in the File Module Provider's storage.
   */
  file_id: string
  /**
   * The registered ID of the File Module Provider that stored the file. If it's different from the
   * response's `active_provider_id`, the file can't be deleted.
   *
   * @example
   * s3_s3
   */
  provider_id: string
  /**
   * The URL of the file.
   */
  url: string
  /**
   * The display name of the file.
   */
  filename: string
  /**
   * The mimetype of the file.
   *
   * @example
   * image/png
   */
  mime_type: string
  /**
   * The size of the file in bytes.
   */
  size: number
  /**
   * The access level of the file.
   */
  access: FileAccessPermission
  /**
   * The alternative text that describes the file.
   */
  alt_text: string | null
  /**
   * Key-value pairs of custom data.
   */
  metadata: Record<string, unknown> | null
  /**
   * The number of records that use the asset. The object's keys are the snake-case names of the records' data
   * models. The asset's file can be deleted only if it's empty.
   *
   * It's returned by the asset API routes, but not when the asset is a relation of another resource.
   *
   * @example
   * {
   *   "product_image": 2
   * }
   */
  reference_counts?: Record<string, number>
  /**
   * The date the asset was created.
   */
  created_at: string
  /**
   * The date the asset was updated.
   */
  updated_at: string
}

/**
 * The details of an asset's reference. A reference states that a record, such as a product image, uses the asset.
 */
export interface AdminAssetReference {
  /**
   * The asset reference's ID.
   */
  id: string
  /**
   * The ID of the asset.
   */
  asset_id: string
  /**
   * The snake-case name of the data model that uses the asset.
   *
   * @example
   * product_image
   */
  reference: string
  /**
   * The ID of the record that uses the asset.
   */
  reference_id: string
  /**
   * The date the asset reference was created.
   */
  created_at: string
  /**
   * The product image that uses the asset, if the `reference` is `product_image`.
   * It's only available when you request it in the `fields` query parameter.
   */
  product_image?: AdminProductImage | null
}
