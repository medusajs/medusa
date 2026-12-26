import { FileAccessPermission } from "./common"

/**
 * The File to be created.
 */
export interface CreateFileDTO {
  /**
   * The name of the uploaded file
   */
  filename: string

  /**
   * The mimetype of the uploaded file
   *
   * @example
   * image/png
   */
  mimeType: string

  /**
   * The file content as a base64-encoded string.
   */
  content: string

  /**
   * The access level of the file. Defaults to private if not passed
   */
  access?: FileAccessPermission

  /**
   * The alternative text that describes the file. It's stored in the file's asset.
   *
   * @since 2.26.0
   */
  alt_text?: string | null

  /**
   * Holds custom data in key-value pairs. It's stored in the file's asset.
   *
   * @since 2.26.0
   */
  metadata?: Record<string, unknown> | null

  /**
   * Whether to record the file as an asset. Defaults to `true`. Pass `false` for temporary
   * files, such as import chunks.
   *
   * @since 2.26.0
   */
  track?: boolean
}

export interface GetUploadFileUrlDTO {
  /**
   * The name of the file to be uploaded
   */
  filename: string

  /**
   * The mimetype of the file to be uploaded
   */
  mimeType?: string

  /**
   * The access level of the file to be uploaded. Defaults to private if not passed
   */
  access?: FileAccessPermission

  /**
   * The exact size of the file to be uploaded, in bytes. Providers that support it
   * sign it into the URL, so an upload of any other size is rejected.
   */
  size?: number
}

/**
 * The attributes to update in an asset. The attributes that describe
 * the stored file, such as its URL, can't be updated.
 *
 * @since 2.26.0
 */
export interface UpdateAssetDTO {
  /**
   * The ID of the asset to update.
   */
  id: string

  /**
   * The display name of the file. Updating it doesn't rename the stored file.
   */
  filename?: string

  /**
   * The alternative text that describes the file.
   */
  alt_text?: string | null

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown> | null
}

/**
 * The asset reference to be created.
 *
 * @since 2.26.0
 */
export interface CreateAssetReferenceDTO {
  /**
   * The ID of the asset that's used.
   */
  asset_id: string

  /**
   * The snake-case name of the data model that uses the asset.
   *
   * @example
   * brand
   */
  reference: string

  /**
   * The ID of the record that uses the asset.
   *
   * @example
   * brand_123
   */
  reference_id: string
}
