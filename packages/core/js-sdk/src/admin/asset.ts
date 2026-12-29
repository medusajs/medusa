import { HttpTypes } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class Asset {
  /**
   * @ignore
   */
  private client: Client
  /**
   * @ignore
   */
  constructor(client: Client) {
    this.client = client
  }

  /**
   * This method retrieves a paginated list of assets. It sends a request to the
   * `/admin/assets` API route.
   *
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of assets, and the ID of the configured File Module Provider.
   *
   * @since 2.26.0
   *
   * @example
   * To retrieve the list of assets:
   *
   * ```ts
   * sdk.admin.asset.list()
   * .then(({ assets, count, limit, offset, active_provider_id }) => {
   *   console.log(assets)
   * })
   * ```
   *
   * To configure the pagination, pass the `limit` and `offset` query parameters.
   *
   * For example, to retrieve only 10 items and skip 10 items:
   *
   * ```ts
   * sdk.admin.asset.list({
   *   limit: 10,
   *   offset: 10
   * })
   * .then(({ assets, count, limit, offset }) => {
   *   console.log(assets)
   * })
   * ```
   *
   * To retrieve only images, filter by the mimetype:
   *
   * ```ts
   * sdk.admin.asset.list({
   *   mime_type: { $like: "image/%" }
   * })
   * .then(({ assets, count, limit, offset }) => {
   *   console.log(assets)
   * })
   * ```
   *
   * Using the `fields` query parameter, you can specify the fields and relations to retrieve
   * in each asset:
   *
   * ```ts
   * sdk.admin.asset.list({
   *   fields: "id,url"
   * })
   * .then(({ assets, count, limit, offset }) => {
   *   console.log(assets)
   * })
   * ```
   */
  async list(query?: HttpTypes.AdminAssetListParams, headers?: ClientHeaders) {
    return this.client.fetch<HttpTypes.AdminAssetListResponse>(
      `/admin/assets`,
      {
        headers,
        query,
      }
    )
  }

  /**
   * This method retrieves an asset by its ID. It sends a request to the
   * `/admin/assets/:id` API route.
   *
   * @param id - The asset's ID.
   * @param query - Configure the fields and relations to retrieve in the asset.
   * @param headers - Headers to pass in the request.
   * @returns The asset's details, and the ID of the configured File Module Provider.
   *
   * @since 2.26.0
   *
   * @example
   * sdk.admin.asset.retrieve("asset_123")
   * .then(({ asset, active_provider_id }) => {
   *   console.log(asset)
   * })
   */
  async retrieve(
    id: string,
    query?: HttpTypes.AdminAssetParams,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminAssetResponse>(
      `/admin/assets/${encodeURIComponent(id)}`,
      {
        headers,
        query,
      }
    )
  }

  /**
   * This method updates an asset's display name, alternative text, or metadata. It doesn't change
   * the stored file. It sends a request to the `/admin/assets/:id` API route.
   *
   * @param id - The asset's ID.
   * @param body - The data to update in the asset.
   * @param query - Configure the fields and relations to retrieve in the asset.
   * @param headers - Headers to pass in the request.
   * @returns The asset's details, and the ID of the configured File Module Provider.
   *
   * @since 2.26.0
   *
   * @example
   * sdk.admin.asset.update("asset_123", {
   *   alt_text: "A red shirt"
   * })
   * .then(({ asset }) => {
   *   console.log(asset)
   * })
   */
  async update(
    id: string,
    body: HttpTypes.AdminUpdateAsset,
    query?: HttpTypes.AdminAssetParams,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminAssetResponse>(
      `/admin/assets/${encodeURIComponent(id)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method retrieves a paginated list of an asset's references. Each reference specifies a record that uses
   * the asset, such as a product image. A file can be deleted only if its asset has no references. It sends a request to the
   * `/admin/assets/:id/references` API route.
   *
   * @param id - The asset's ID.
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of the asset's references.
   *
   * @since 2.26.0
   *
   * @example
   * To retrieve the asset's references:
   *
   * ```ts
   * sdk.admin.asset.listReferences("asset_123")
   * .then(({ references, count, limit, offset }) => {
   *   console.log(references)
   * })
   * ```
   *
   * To retrieve only the product images that use the asset, along with their products:
   *
   * ```ts
   * sdk.admin.asset.listReferences("asset_123", {
   *   reference: "product_image",
   *   fields: "+product_image.id,+product_image.product.title"
   * })
   * .then(({ references }) => {
   *   console.log(references)
   * })
   * ```
   */
  async listReferences(
    id: string,
    query?: HttpTypes.AdminAssetReferenceParams,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminAssetReferencesResponse>(
      `/admin/assets/${encodeURIComponent(id)}/references`,
      {
        headers,
        query,
      }
    )
  }

  /**
   * This method deletes an asset's reference, which unlinks the record that uses the asset from it. The asset and
   * its file aren't deleted. If the record is a product image, Medusa then removes the image from its product
   * in the background. It sends a request to the `/admin/assets/:id/references/:reference_id` API route.
   *
   * @param id - The asset's ID.
   * @param referenceId - The asset reference's own `id`, not its `reference_id`, which is the ID of the record that
   * uses the asset.
   * @param headers - Headers to pass in the request.
   * @returns The deletion's details.
   *
   * @since 2.26.0
   *
   * @example
   * sdk.admin.asset.deleteReference("asset_123", "assetref_123")
   * .then(({ deleted }) => {
   *   console.log(deleted)
   * })
   */
  async deleteReference(
    id: string,
    referenceId: string,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminAssetReferenceDeleteResponse>(
      `/admin/assets/${encodeURIComponent(id)}/references/${encodeURIComponent(referenceId)}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }
}
