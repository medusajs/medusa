import { DeleteResponse, PaginatedResponse } from "../../common"
import { AdminAsset, AdminAssetReference } from "./entities"

/**
 * The details of the File Module Provider that is currently configured.
 */
export interface AdminAssetActiveProvider {
  /**
   * The registered ID of the File Module Provider that is currently configured. Assets with a
   * different `provider_id` were stored by another provider, so their files can't be deleted.
   */
  active_provider_id: string
}

/**
 * The asset's details.
 */
export interface AdminAssetResponse extends AdminAssetActiveProvider {
  /**
   * The asset's details.
   */
  asset: AdminAsset
}

/**
 * The paginated list of assets.
 */
export interface AdminAssetListResponse
  extends
    PaginatedResponse<{
      /**
       * The list of assets.
       */
      assets: AdminAsset[]
    }>,
    AdminAssetActiveProvider {}

/**
 * The details of the asset reference's deletion. The `id` is the asset reference's ID, not the ID of the
 * record that used the asset.
 */
export interface AdminAssetReferenceDeleteResponse extends DeleteResponse<"asset_reference"> {}

/**
 * The paginated list of an asset's references.
 */
export interface AdminAssetReferencesResponse extends PaginatedResponse<{
  /**
   * The list of references to the asset.
   */
  references: AdminAssetReference[]
}> {}
