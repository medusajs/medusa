import { HttpTypes } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class OrderEdit {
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
   * This method creates an order edit request. It sends a HTTP request to the
   * [Create Order Edit](https://docs.medusajs.com/api/admin/order-edits/create-order-edit)
   * API route.
   *
   * @param body - The order edit's details.
   * @param query - Configure the fields to retrieve in the order edit.
   * @param headers - Headers to pass in the request.
   * @returns The order edit's details.
   *
   * @example
   * sdk.admin.orderEdit.initiateRequest({
   *   order_id: "order_123"
   * })
   * .then(({ order_change }) => {
   *   console.log(order_change)
   * })
   */
  async initiateRequest(
    body: HttpTypes.AdminInitiateOrderEditRequest,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditResponse>(
      `/admin/order-edits`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method changes an order edit to requested. It sends a request to the
   * [Request Order Edit](https://docs.medusajs.com/api/admin/order-edits/request-order-edit)
   * API route.
   *
   * @param id - The ID of the order that is being edited.
   * @param body - The order edit request's details.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.request("order_123", {
   *   no_notification: false
   * })
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async request(
    id: string,
    body?: HttpTypes.AdminRequestOrderEdit,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/request`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method confirms an order edit and applies it on the order. It sends a request
   * to the [Confirm Order Edit](https://docs.medusajs.com/api/admin/order-edits/confirm-order-edit)
   * API route.
   *
   * @param id - The ID of the order that is being edited.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.confirm("order_123")
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async confirm(
    id: string,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/confirm`,
      {
        method: "POST",
        headers,
        query,
      }
    )
  }

  /**
   * This method cancels a requested order edit. It sends a request to the
   * [Cancel Order Edit](https://docs.medusajs.com/api/admin/order-edits/cancel-order-edit)
   * API route.
   *
   * @param id - The ID of the order that is being edited.
   * @param query - Query parameters
   * @param headers - Headers to pass in the request.
   * @returns The deletion's details.
   *
   * @example
   * sdk.admin.orderEdit.cancelRequest("order_123")
   * .then(({ deleted }) => {
   *   console.log(deleted)
   * })
   */
  async cancelRequest(
    id: string,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditDeleteResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers,
        query,
      }
    )
  }

  /**
   * This method adds items to an order edit. These items will have the action `ITEM_ADD`.
   *
   * The method sends a request to the [Add Items](https://docs.medusajs.com/api/admin/order-edits/add-items)
   * API route.
   *
   * @param id - The ID of the order that is being edited.
   * @param body - The items to add.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.addItems("order_123", {
   *   items: [
   *     {
   *       variant_id: "variant_123",
   *       quantity: 1
   *     }
   *   ]
   * })
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async addItems(
    id: string,
    body: HttpTypes.AdminAddOrderEditItems,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/items`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method updates the quantity and other details of an item in an order. It sends a request to the
   * [Update Item Quantity](https://docs.medusajs.com/api/admin/order-edits/update-item-quantity)
   * API route.
   *
   * You can also use this method to remove an item from an order by setting the `quantity` to `0`.
   *
   * @param id - The ID of the order that is being edited.
   * @param itemId - The item's ID in the order.
   * @param body - The data to edit in the item.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.updateOriginalItem(
   *   "order_123",
   *   "orli_123",
   *   {
   *     quantity: 1
   *   }
   * )
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async updateOriginalItem(
    id: string,
    itemId: string,
    body: HttpTypes.AdminUpdateOrderEditItem,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/items/item/${encodeURIComponent(itemId)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method updates an added item in the order edit by the ID of the item's `ITEM_ADD` action.
   *
   * Every item has an `actions` property, whose value is an array of actions.
   * You can check the action's name using its `action` property, and use the value of the `id` property.
   *
   * It sends a request
   * to the [Update Item](https://docs.medusajs.com/api/admin/order-edits/update-item)
   * API route.
   *
   * @param id - The ID of the order that is being edited.
   * @param actionId - The id of the new item's `ITEM_ADD` action.
   * @param body - The data to update.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.updateAddedItem(
   *   "order_123",
   *   "orli_123",
   *   {
   *     quantity: 1
   *   }
   * )
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async updateAddedItem(
    id: string,
    actionId: string,
    body: HttpTypes.AdminUpdateOrderEditItem,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/items/${encodeURIComponent(actionId)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method removes an added item in the order edit by the ID of the item's `ITEM_ADD` action.
   *
   * Every item has an `actions` property, whose value is an array of actions.
   * You can check the action's name using its `action` property, and use the value of the `id` property.
   *
   * @param id - The ID of the order that is being edited.
   * @param actionId - The id of the new item's `ITEM_ADD` action.
   * @param query - Configure the fields to retrieve in the order preview.
   * @param headers - Headers to pass in the request.
   * @returns The order preview's details.
   *
   * @example
   * sdk.admin.orderEdit.removeAddedItem(
   *   "order_123",
   *   "orli_123",
   * )
   * .then(({ order_preview }) => {
   *   console.log(order_preview)
   * })
   */
  async removeAddedItem(
    id: string,
    actionId: string,
    query?: HttpTypes.SelectParams,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminOrderEditPreviewResponse>(
      `/admin/order-edits/${encodeURIComponent(id)}/items/${encodeURIComponent(actionId)}`,
      {
        method: "DELETE",
        headers,
        query,
      }
    )
  }
}
