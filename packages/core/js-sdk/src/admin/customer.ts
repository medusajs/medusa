import { HttpTypes, SelectParams } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

export class Customer {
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
   * This method creates a customer. It sends a request to the
   * [Create Customer](https://docs.medusajs.com/api/admin/customers/create-customer) API route.
   *
   * @param body - The customer's details.
   * @param query - Configure the fields to retrieve in the customer.
   * @param headers - Headers to pass in the request.
   * @returns The customer's details.
   *
   * @example
   * sdk.admin.customer.create({
   *   email: "customer@gmail.com"
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async create(
    body: HttpTypes.AdminCreateCustomer,
    query?: SelectParams,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method updates a customer's details. It sends a request to the
   * [Update Customer](https://docs.medusajs.com/api/admin/customers/update-a-customer) API route.
   *
   * @param id - The customer's ID.
   * @param body - The details to update of the customer.
   * @param query - Configure the fields to retrieve in the customer.
   * @param headers - Headers to pass in the request.
   * @returns The customer's details.
   *
   * @example
   * sdk.admin.customer.update("cus_123", {
   *   first_name: "John"
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async update(
    id: string,
    body: HttpTypes.AdminUpdateCustomer,
    query?: SelectParams,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method retrieves a paginated list of customers. It sends a request to the
   * [List Customers](https://docs.medusajs.com/api/admin/customers/list-customers)
   * API route.
   *
   * @param queryParams - Filters and pagination configurations.
   * @param headers - Headers to pass in the request.
   * @returns The paginated list of customers.
   *
   * @example
   * To retrieve the list of customers:
   *
   * ```ts
   * sdk.admin.customer.list()
   * .then(({ customers, count, limit, offset }) => {
   *   console.log(customers)
   * })
   * ```
   *
   * To configure the pagination, pass the `limit` and `offset` query parameters.
   *
   * For example, to retrieve only 10 items and skip 10 items:
   *
   * ```ts
   * sdk.admin.customer.list({
   *   limit: 10,
   *   offset: 10
   * })
   * .then(({ customers, count, limit, offset }) => {
   *   console.log(customers)
   * })
   * ```
   *
   * Using the `fields` query parameter, you can specify the fields and relations to retrieve
   * in each customer:
   *
   * ```ts
   * sdk.admin.customer.list({
   *   fields: "id,*groups"
   * })
   * .then(({ customers, count, limit, offset }) => {
   *   console.log(customers)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/store/select-fields-and-relations).
   */
  async list(
    queryParams?: HttpTypes.AdminCustomerFilters,
    headers?: ClientHeaders
  ) {
    return this.client.fetch<HttpTypes.AdminCustomerListResponse>(
      `/admin/customers`,
      {
        headers,
        query: queryParams,
      }
    )
  }

  /**
   * This method exports the customers matching the specified filters. It sends
   * a request to the Export Customers API route.
   *
   * The export runs in the background. When it finishes, a notification with a
   * link to the exported file is sent through the `feed` channel, which the
   * admin dashboard displays.
   *
   * This is useful for satisfying data subject access requests (for example,
   * GDPR Article 15).
   *
   * @param body - The export's configuration, such as the file format.
   * @param query - Filters and fields to determine which customers to export.
   * @param headers - Headers to pass in the request.
   * @returns The export's transaction details.
   *
   * @since 2.18.0
   *
   * @example
   * sdk.admin.customer.export({
   *   format: "json"
   * }, {
   *   fields: "id,email,*addresses,*orders",
   *   id: "cus_123"
   * })
   * .then(({ transaction_id }) => {
   *   console.log(transaction_id)
   * })
   */
  async export(
    body: HttpTypes.AdminExportCustomerRequest,
    query?: HttpTypes.AdminCustomerFilters,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminExportCustomerResponse>(
      `/admin/customers/export`,
      {
        method: "POST",
        headers,
        body,
        query,
      }
    )
  }

  /**
   * This method retrieves a customer by its ID. It sends a request to the
   * [Get Customer](https://docs.medusajs.com/api/admin/customers/get-a-customer)
   * API route.
   *
   * @param id - The customer's ID.
   * @param query - Configure the fields to retrieve in the customer.
   * @param headers - Headers to pass in the request.
   * @returns The customer's details.
   *
   * @example
   * To retrieve a customer by its ID:
   *
   * ```ts
   * sdk.admin.customer.retrieve("cus_123")
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   * ```
   *
   * To specify the fields and relations to retrieve:
   *
   * ```ts
   * sdk.admin.customer.retrieve("cus_123", {
   *   fields: "id,*groups"
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   * ```
   *
   * Learn more about the `fields` property in the [API reference](https://docs.medusajs.com/api/store/select-fields-and-relations).
   */
  async retrieve(id: string, query?: SelectParams, headers?: ClientHeaders) {
    return this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}`,
      {
        query,
        headers,
      }
    )
  }

  /**
   * This method deletes a customer by its ID. It sends a request to the
   * [Delete Customer](https://docs.medusajs.com/api/admin/customers/delete-a-customer)
   * API route.
   *
   * @param id - The customer's ID.
   * @param headers - Headers to pass in the request.
   * @returns The deletion's details.
   *
   * @example
   * sdk.admin.customer.delete("cus_123")
   * .then(({ deleted }) => {
   *   console.log(deleted)
   * })
   */
  async delete(id: string, headers?: ClientHeaders) {
    return this.client.fetch<HttpTypes.AdminCustomerDeleteResponse>(
      `/admin/customers/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }

  /**
   * This method manages customer groups for a customer.
   * It sends a request to the [Manage Customers](https://docs.medusajs.com/api/admin/customers/manage-customer-groups)
   * API route.
   *
   * @param id - The customer's ID.
   * @param body - The groups to add customer to or remove customer from.
   * @param headers - Headers to pass in the request
   * @returns The customers details.
   *
   * @example
   * sdk.admin.customer.batchCustomerGroups("cus_123", {
   *   add: ["cusgroup_123"],
   *   remove: ["cusgroup_321"]
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async batchCustomerGroups(
    id: string,
    body: HttpTypes.AdminBatchLink,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}/customer-groups`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method creates a customer address. It sends a request to the
   * [Create Customer Address](https://docs.medusajs.com/api/admin/customers/add-address)
   * API route.
   *
   * @param id - The customer's ID.
   * @param body - The customer address's details.
   * @param headers - Headers to pass in the request.
   * @returns The customer address's details.
   *
   * @example
   * sdk.admin.customer.createAddress("cus_123", {
   *   address_1: "123 Main St",
   *   city: "Anytown",
   *   country_code: "US",
   *   postal_code: "12345"
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async createAddress(
    id: string,
    body: HttpTypes.AdminCreateCustomerAddress,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}/addresses`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method updates a customer address. It sends a request to the
   * [Update Customer Address](https://docs.medusajs.com/api/admin/customers/update-address)
   * API route.
   *
   * @param id - The customer's ID.
   * @param addressId - The customer address's ID.
   * @param body - The customer address's details.
   * @param headers - Headers to pass in the request.
   * @returns The customer address's details.
   *
   * @example
   * sdk.admin.customer.updateAddress("cus_123", "cus_addr_123", {
   *   address_1: "123 Main St",
   *   city: "Anytown",
   *   country_code: "US",
   *   postal_code: "12345"
   * })
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async updateAddress(
    id: string,
    addressId: string,
    body: HttpTypes.AdminUpdateCustomerAddress,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
      {
        method: "POST",
        headers,
        body,
      }
    )
  }

  /**
   * This method deletes a customer address. It sends a request to the
   * [Delete Customer Address](https://docs.medusajs.com/api/admin/customers/remove-an-address-from-customer)
   * API route.
   *
   * @param id - The customer's ID.
   * @param addressId - The customer address's ID.
   * @param headers - Headers to pass in the request.
   * @returns The customer address's details.
   *
   * @example
   * sdk.admin.customer.deleteAddress("cus_123", "cus_addr_123")
   * .then(({ customer }) => {
   *   console.log(customer)
   * })
   */
  async deleteAddress(id: string, addressId: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminCustomerResponse>(
      `/admin/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }

  /**
   * This method retrieves a customer address by its ID. It sends a request to the
   * [Get Customer Address](https://docs.medusajs.com/api/admin/customers/list-addresses-2)
   * API route.
   *
   * @param id - The customer's ID.
   * @param addressId - The customer address's ID.
   * @param headers - Headers to pass in the request.
   * @returns The customer address's details.
   *
   * @example
   * sdk.admin.customer.retrieveAddress("cus_123", "cus_addr_123")
   * .then(({ address }) => {
   *   console.log(address)
   * })
   */
  async retrieveAddress(
    id: string,
    addressId: string,
    headers?: ClientHeaders
  ) {
    return await this.client.fetch<HttpTypes.AdminCustomerAddressResponse>(
      `/admin/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
      {
        headers,
      }
    )
  }

  /**
   * This method retrieves a list of customer addresses. It sends a request to the
   * [List Customer Addresses](https://docs.medusajs.com/api/admin/customers/list-addresses)
   * API route.
   *
   * @param id - The customer's ID.
   * @param headers - Headers to pass in the request.
   * @returns The list of customer addresses.
   *
   * @example
   * sdk.admin.customer.listAddresses("cus_123")
   * .then(({ addresses }) => {
   *   console.log(addresses)
   * })
   */
  async listAddresses(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminCustomerAddressListResponse>(
      `/admin/customers/${encodeURIComponent(id)}/addresses`,
      {
        headers,
      }
    )
  }
}
