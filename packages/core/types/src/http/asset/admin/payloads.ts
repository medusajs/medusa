/**
 * The data to update in an asset. The attributes that describe the stored file, such as its URL,
 * can't be updated.
 */
export interface AdminUpdateAsset {
  /**
   * The display name of the file. Updating it doesn't rename the stored file.
   */
  filename?: string
  /**
   * The alternative text that describes the file.
   */
  alt_text?: string | null
  /**
   * Key-value pairs of custom data. They're merged with the asset's existing metadata. To remove a
   * key, set its value to an empty string.
   */
  metadata?: Record<string, unknown> | null
}
