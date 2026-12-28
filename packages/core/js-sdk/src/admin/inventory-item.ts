import { HttpTypes, SelectParams } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class InventoryItem {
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
   * This method creates an inventory item. It sends a request to the
   * [Create Inventory Item](https://docs.medusajs.com/api/admin/inventory-items/create-inventory-item)
   * API route.
   *
   * @param body - The inventory item's details.
   * @param query - Configure the fields to retrieve in the inventory item.
   * @param headers - Headers to pass in the request.
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.create({
   *   sku: "SHIRT"
   * })
   * .then(({ inventory_item }) => {
   *   console.log(inventory_item)
   * })
   */
  async create(
    body: HttpTypes.AdminCreateInventoryItem,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemResponse>(
      `/admin/inventory-items`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method updates an inventory level. It sends a request to the
   * [Update Inventory Item](https://docs.medusajs.com/api/admin/inventory-items/update-an-inventory-item)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param body - The data to update.
   * @param query - Configure the fields to retrieve in the inventory item.
   * @param headers - Headers to pass in the request.
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.update("iitem_123", {
   *   sku: "SHIRT"
   * })
   * .then(({ inventory_item }) => {
   *   console.log(inventory_item)
   * })
   */
  async update(
    id: string,
    body: HttpTypes.AdminUpdateInventoryItem,
    query?: SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method exports inventory items to a CSV file. The CSV file includes the
   * inventory levels of each item per stock location. It sends a request to the
   * [Export Inventory Items](https://docs.medusajs.com/api/admin/inventory-items/export-inventory-items)
   * API route.
   *
   * The export is processed asynchronously. Once it's done, admin users receive
   * a notification with the URL to download the exported file.
   *
   * @param body - The export's details.
   * @param query - Filters to select which inventory items to export.
   * @param headers - Headers to pass in the request.
   * @returns The ID of the workflow transaction processing the export.
   *
   * @example
   * sdk.admin.inventoryItem.export({})
   * .then(({ transaction_id }) => {
   *   console.log(transaction_id)
   * })
   */
  async export(
    body: HttpTypes.AdminExportInventoryItemRequest,
    query?: HttpTypes.AdminInventoryItemsParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminExportInventoryItemResponse>(
      `/admin/inventory-items/export`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method retrieves a paginated list of inventory items. It sends a request to the
   * [List Inventory Items](https://docs.medusajs.com/api/admin/inventory-items/list-inventory-items)
   * API route.
   *
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of inventory items.
   *
   * @example
   * To retrieve the list of inventory items:
   *
   * ```ts
   * sdk.admin.inventoryItem.list()
   * .then(({ inventory_items, count, limit, offset }) => {
   *   console.log(inventory_items)
   * })
   * ```
   *
   * To configure the pagination, pass the `limit` and `offset` query parameters.
   *
   * For example, to retrieve only 10 items and skip 10 items:
   *
   * ```ts
   * sdk.admin.inventoryItem.list({
   *   limit: 10,
   *   offset: 10
   * })
   * .then(({ inventory_items, count, limit, offset }) => {
   *   console.log(inventory_items)
   * })
   * ```
   *
   * Using the `fields` query parameter, you can specify the fields and relations to retrieve
   * in each inventory item:
   *
   * ```ts
   * sdk.admin.inventoryItem.list({
   *   fields: "id,*location_levels"
   * })
   * .then(({ inventory_items, count, limit, offset }) => {
   *   console.log(inventory_items)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/store/select-fields-and-relations).
   */
  async list(
    query?: HttpTypes.AdminInventoryItemsParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemListResponse>(
      `/admin/inventory-items`,
      {
        query,
        headers,
      }
    )
  }

  /**
   * This method retrieves an inventory item by its ID. It sends a request to the
   * [Get Inventory Item](https://docs.medusajs.com/api/admin/inventory-items/get-a-inventory-item) API route.
   *
   * @param id - The inventory item's ID.
   * @param query - Configure the fields to retrieve in the inventory item.
   * @param headers - Headers to pass in the request
   * @returns The inventory item's details.
   *
   * @example
   * To retrieve an inventory item by its ID:
   *
   * ```ts
   * sdk.admin.inventoryItem.retrieve("iitem_123")
   * .then(({ inventory_item }) => {
   *   console.log(inventory_item)
   * })
   * ```
   *
   * To specify the fields and relations to retrieve:
   *
   * ```ts
   * sdk.admin.inventoryItem.retrieve("iitem_123", {
   *   fields: "id,*location_levels"
   * })
   * .then(({ inventory_item }) => {
   *   console.log(inventory_item)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/store/select-fields-and-relations).
   */
  async retrieve(id: string, query?: SelectParams, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}`,
      {
        query,
        headers,
      }
    )
  }

  /**
   * This method deletes an inventory item. This sends a request to the
   * [Delete Inventory Item](https://docs.medusajs.com/api/admin/inventory-items/delete-inventory-item)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param headers - Headers to pass in the request
   * @returns The deletion's details.
   *
   * @example
   * sdk.admin.inventoryItem.delete("iitem_123")
   * .then(({ deleted }) => {
   *   console.log(deleted)
   * })
   */
  async delete(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemDeleteResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }

  /**
   * This method retrieves a paginated list of inventory levels that belong to an inventory item.
   * It sends a request to the [List Inventory Items](https://docs.medusajs.com/api/admin/inventory-items/list-inventory-items)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param query - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of inventory levels.
   *
   * @example
   * To retrieve the list of inventory levels:
   *
   * ```ts
   * sdk.admin.inventoryItem.listLevels("iitem_123")
   * .then(({ inventory_levels, count, limit, offset }) => {
   *   console.log(inventory_levels)
   * })
   * ```
   *
   * To configure the pagination, pass the `limit` and `offset` query parameters.
   *
   * For example, to retrieve only 10 items and skip 10 items:
   *
   * ```ts
   * sdk.admin.inventoryItem.listLevels("iitem_123", {
   *   limit: 10,
   *   offset: 10
   * })
   * .then(({ inventory_levels, count, limit, offset }) => {
   *   console.log(inventory_levels)
   * })
   * ```
   *
   * Using the `fields` query parameter, you can specify the fields and relations to retrieve
   * in each inventory level:
   *
   * ```ts
   * sdk.admin.inventoryItem.listLevels("iitem_123", {
   *   fields: "id,*inventory_item"
   * })
   * .then(({ inventory_levels, count, limit, offset }) => {
   *   console.log(inventory_levels)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/store/select-fields-and-relations).
   */
  async listLevels(
    id: string,
    query?: HttpTypes.AdminInventoryLevelFilters,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminInventoryLevelListResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}/location-levels`,
      {
        query,
        headers,
      }
    )
  }

  /**
   * This method updates the inventory level of the specified inventory item and
   * stock location.
   *
   * This method sends a request to the
   * [Update Inventory Level](https://docs.medusajs.com/api/admin/inventory-items/update-inventory-level)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param locationId - The stock location's ID.
   * @param body - The details to update.
   * @param query - Configure the fields to retrieve in the inventory item.
   * @param headers - Headers to pass in the request
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.updateLevel(
   *   "iitem_123",
   *   "sloc_123",
   *   {
   *     stocked_quantity: 10
   *   }
   * )
   * .then(({ inventory_item }) => {
   *   console.log(inventory_item)
   * })
   */
  async updateLevel(
    id: string,
    locationId: string,
    body: HttpTypes.AdminUpdateInventoryLevel,
    query?: SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminInventoryItemResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}/location-levels/${encodeURIComponent(locationId)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method deletes an inventory level associated with an inventory item
   * and a stock location.
   *
   * This method sends a request to the
   * [Remove Inventory Level](https://docs.medusajs.com/api/admin/inventory-items/remove-inventory-level)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param locationId - The stock location's ID.
   * @param headers - Headers to pass in the request
   * @returns The deletion's details.
   *
   * @example
   * sdk.admin.inventoryItem.deleteLevel(
   *   "iitem_123",
   *   "sloc_123",
   * )
   * .then(({ deleted, parent: inventoryItem }) => {
   *   console.log(deleted, inventoryItem)
   * })
   */
  async deleteLevel(id: string, locationId: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminInventoryLevelDeleteResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}/location-levels/${encodeURIComponent(locationId)}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }

  /**
   * This method manages the inventory levels of an inventory item. It sends a request to the
   * [Manage Inventory Levels](https://docs.medusajs.com/api/admin/inventory-items/manage-inventory-levels-2)
   * API route.
   *
   * @deprecated Use `batchInventoryItemLocationLevels` instead.
   *
   * @param id - The inventory item's ID.
   * @param body - The inventory levels to create or delete.
   * @param query - Configure the fields to retrieve in the inventory item.
   * @param headers - Headers to pass in the request
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.batchUpdateLevels("iitem_123", {
   *   create: [{
   *     location_id: "sloc_123",
   *     stocked_quantity: 10
   *   }],
   *   delete: ["ilvl_123"]
   * })
   * .then(({ created, updated, deleted }) => {
   *   console.log(created, updated, deleted)
   * })
   */
  async batchUpdateLevels(
    id: string,
    body: HttpTypes.AdminBatchInventoryItemLocationLevels,
    query?: SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminBatchInventoryItemLocationLevelsResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}/location-levels/batch`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method manages the inventory levels of an inventory item. It sends a request to the
   * [Manage Inventory Levels](https://docs.medusajs.com/api/admin/inventory-items/manage-inventory-levels-2)
   * API route.
   *
   * @param id - The inventory item's ID.
   * @param body - The inventory levels to create, update or delete, and an optional `force` flag.
   * @param headers - Headers to pass in the request
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.batchInventoryItemLocationLevels("iitem_123", {
   *   create: [{
   *     location_id: "sloc_123",
   *     stocked_quantity: 10
   *   }],
   *   delete: ["ilvl_123"]
   * })
   * .then(({ created, updated, deleted }) => {
   *   console.log(created, updated, deleted)
   * })
   */
  async batchInventoryItemLocationLevels(
    id: string,
    body: HttpTypes.AdminBatchInventoryItemLocationLevels,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminBatchInventoryItemLocationLevelsResponse>(
      `/admin/inventory-items/${encodeURIComponent(id)}/location-levels/batch`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method manages the inventory levels of multiple inventory items.
   *
   * @param body - The inventory levels to create, update or delete, and an optional `force` flag.
   * @param headers - Headers to pass in the request
   * @returns The inventory item's details.
   *
   * @example
   * sdk.admin.inventoryItem.batchInventoryItemsLocationLevels({
   *   create: [{
   *     inventory_item_id: "iitem_123",
   *     location_id: "sloc_123",
   *     stocked_quantity: 10
   *   }],
   *   delete: ["ilvl_123"]
   * })
   * .then(({ created, updated, deleted }) => {
   *   console.log(created, updated, deleted)
   * })
   */
  async batchInventoryItemsLocationLevels(
    body: HttpTypes.AdminBatchInventoryItemsLocationLevels,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminBatchInventoryItemsLocationLevelsResponse>(
      `/admin/inventory-items/location-levels/batch`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }
}
