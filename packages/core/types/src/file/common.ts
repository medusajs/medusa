import { BaseFilterable, OperatorMap } from "../dal"

/**
 * The access level of the file.
 */
export type FileAccessPermission = "public" | "private"

/**
 * The File details.
 */
export interface FileDTO {
  /**
   * The ID of the file. You can use this ID later to
   * retrieve or delete the file.
   */
  id: string
  /**
   * The URL of the file.
   */
  url: string
  /**
   * The asset that records the file. It's `null` if the file isn't tracked, such as a file created with
   * `track: false`, or uploaded to the storage without the File Module's `createFiles` method.
   *
   * The File Module always sets it. It's optional so that custom implementations can omit it.
   *
   * @since 2.26.0
   */
  asset?: AssetDTO | null
}

/**
 * @interface
 *
 * Filters to apply on a currency.
 */
export interface FilterableFileProps {
  /**
   * The file ID to filter by.
   */
  id?: string
}

export interface UploadFileUrlDTO {
  /**
   * The URL of the file.
   */
  url: string
  /**
   * The file's key allowing you to later
   * identify the file in the third-party
   * system. For example, the S3 Module Provider
   * returns the file's key in S3, whereas the
   * Local File Module Provider returns the file's
   * path.
   */
  key: string
}

/**
 * The asset details. An asset is the record of a file stored through
 * the File Module.
 *
 * @since 2.26.0
 */
export interface AssetDTO {
  /**
   * The ID of the asset.
   */
  id: string
  /**
   * The key of the file in the File Module Provider's storage. This is
   * the same value as the `id` of a {@link FileDTO}.
   */
  file_id: string
  /**
   * The registered ID of the File Module Provider that stored the file.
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
   * Holds custom data in key-value pairs.
   */
  metadata: Record<string, unknown> | null
  /**
   * The references to the records that use the asset.
   *
   * @expandable
   */
  references?: AssetReferenceDTO[]
  /**
   * The creation date of the asset.
   */
  created_at: Date | string
  /**
   * The update date of the asset.
   */
  updated_at: Date | string
  /**
   * The deletion date of the asset.
   */
  deleted_at: Date | string | null
}

/**
 * The filters to apply on the retrieved assets.
 *
 * @since 2.26.0
 */
export interface FilterableAssetProps extends BaseFilterable<FilterableAssetProps> {
  /**
   * Search through the assets' filenames and alternative texts using this search term.
   */
  q?: string
  /**
   * The IDs to filter the assets by.
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the key of the file in the File Module Provider's storage.
   */
  file_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the registered ID of the File Module Provider that stored the file.
   */
  provider_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the URL of the file.
   */
  url?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the display name of the file.
   */
  filename?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the mimetype of the file.
   */
  mime_type?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the access level of the file.
   */
  access?:
    | FileAccessPermission
    | FileAccessPermission[]
    | OperatorMap<FileAccessPermission | FileAccessPermission[]>
  /**
   * Filter by the assets' creation date.
   */
  created_at?: OperatorMap<string>
  /**
   * Filter by the assets' update date.
   */
  updated_at?: OperatorMap<string>
}

/**
 * The asset reference details. A reference states that a record of any data model uses
 * an asset. An asset can't be deleted while it has references.
 *
 * @since 2.26.0
 */
export interface AssetReferenceDTO {
  /**
   * The ID of the asset reference.
   */
  id: string
  /**
   * The ID of the asset that's used.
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
   *
   * @example
   * img_123
   */
  reference_id: string
  /**
   * The asset that's used.
   *
   * @expandable
   */
  asset?: AssetDTO
  /**
   * The creation date of the asset reference.
   */
  created_at: Date | string
  /**
   * The update date of the asset reference.
   */
  updated_at: Date | string
}

/**
 * The filters to apply on the retrieved asset references.
 *
 * @since 2.26.0
 */
export interface FilterableAssetReferenceProps extends BaseFilterable<FilterableAssetReferenceProps> {
  /**
   * The IDs to filter the asset references by.
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the ID of the asset.
   */
  asset_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the snake-case name of the data model that uses the asset.
   */
  reference?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the ID of the record that uses the asset.
   */
  reference_id?: string | string[] | OperatorMap<string | string[]>
}

/**
 * The assets to count the references of.
 *
 * @since 2.26.0
 */
export interface AssetReferenceCountFilters {
  /**
   * The IDs of the assets.
   */
  asset_id: string | string[]
}

/**
 * The number of records of a data model that use an asset.
 *
 * @since 2.26.0
 */
export interface AssetReferenceCountDTO {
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
   * The number of the data model's records that use the asset.
   */
  count: number
}
