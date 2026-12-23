import { BaseFilterable, OperatorMap } from "../../../dal"
import { FileAccessPermission } from "../../../file"
import { FindParams, SelectParams } from "../../common"

/**
 * The query parameters used when retrieving an asset.
 */
export interface AdminAssetParams extends SelectParams {}

/**
 * The filters and pagination configurations to apply when listing assets.
 */
export interface AdminAssetListParams
  extends FindParams, BaseFilterable<AdminAssetListParams> {
  /**
   * Query or keywords to search the assets' filenames and alternative texts.
   */
  q?: string
  /**
   * Filter by asset ID(s).
   */
  id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the mimetype of the file.
   */
  mime_type?: string | string[] | OperatorMap<string | string[]>
  /**
   * Filter by the access level of the file.
   */
  access?: FileAccessPermission | FileAccessPermission[]
  /**
   * Filter by the registered ID of the File Module Provider that stored the file.
   */
  provider_id?: string | string[] | OperatorMap<string | string[]>
  /**
   * Apply filters on the creation date.
   */
  created_at?: OperatorMap<string>
  /**
   * Apply filters on the update date.
   */
  updated_at?: OperatorMap<string>
}

/**
 * The filters and pagination configurations to apply when listing an asset's references.
 */
export interface AdminAssetReferenceParams extends FindParams {
  /**
   * Filter by the snake-case name(s) of the data models that use the asset.
   */
  reference?: string | string[]
}
