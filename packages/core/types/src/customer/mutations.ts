import { MetadataType } from "../common"
import {
  FilterableCustomerAddressProps,
  FilterableCustomerGroupProps,
  FilterableCustomerProps,
} from "./common"

/**
 * The customer address to be created.
 */
export interface CreateCustomerAddressDTO {
  /**
   * The address's name.
   */
  address_name?: string | null

  /**
   * Whether the address is default shipping.
   */
  is_default_shipping?: boolean

  /**
   * Whether the address is the default for billing.
   */
  is_default_billing?: boolean

  /**
   * The associated customer's ID.
   */
  customer_id: string

  /**
   * The company.
   */
  company?: string | null

  /**
   * The first name.
   */
  first_name?: string | null

  /**
   * The last name.
   */
  last_name?: string | null

  /**
   * The address 1.
   */
  address_1?: string | null

  /**
   * The address 2.
   */
  address_2?: string | null

  /**
   * The city.
   */
  city?: string | null

  /**
   * The country code.
   */
  country_code?: string | null

  /**
   * The lower-case [ISO 3166-2](https://en.wikipedia.org/wiki/ISO_3166-2) province of the address.
   */
  province?: string | null

  /**
   * The postal code.
   */
  postal_code?: string | null

  /**
   * The phone.
   */
  phone?: string | null

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes to update in the customer's address.
 */
export interface UpdateCustomerAddressDTO {
  /**
   * The ID of the address.
   */
  id?: string

  /**
   * The address's name.
   */
  address_name?: string | null

  /**
   * Whether the address is the default for shipping.
   */
  is_default_shipping?: boolean

  /**
   * Whether the address is the default for billing.
   */
  is_default_billing?: boolean

  /**
   * The associated customer's ID.
   */
  customer_id?: string | null

  /**
   * The company.
   */
  company?: string | null

  /**
   * The first name.
   */
  first_name?: string | null

  /**
   * The last name.
   */
  last_name?: string | null

  /**
   * The address 1.
   */
  address_1?: string | null

  /**
   * The address 2.
   */
  address_2?: string | null

  /**
   * The city.
   */
  city?: string | null

  /**
   * The country code.
   */
  country_code?: string | null

  /**
   * The lower-case [ISO 3166-2](https://en.wikipedia.org/wiki/ISO_3166-2) province of the address.
   */
  province?: string | null

  /**
   * The postal code.
   */
  postal_code?: string | null

  /**
   * The phone.
   */
  phone?: string | null

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The customer to be created.
 */
export interface CreateCustomerDTO {
  /**
   * The company name of the customer.
   */
  company_name?: string | null

  /**
   * The first name of the customer.
   */
  first_name?: string | null

  /**
   * The last name of the customer.
   */
  last_name?: string | null

  /**
   * The email of the customer.
   */
  email?: string | null

  /**
   * The phone of the customer.
   */
  phone?: string | null

  /**
   * Who created the customer.
   */
  created_by?: string | null

  /**
   * Whether the customer has an account.
   */
  has_account?: boolean

  /**
   * The addresses of the customer.
   */
  addresses?: Omit<CreateCustomerAddressDTO, "customer_id">[]

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes to update in the customer.
 */
export interface UpdateCustomerDTO {
  /**
   * The ID of the customer.
   */
  id: string

  /**
   * The company name of the customer.
   */
  company_name?: string | null

  /**
   * The first name of the customer.
   */
  first_name?: string | null

  /**
   * The last name of the customer.
   */
  last_name?: string | null

  /**
   * The email of the customer.
   */
  email?: string | null

  /**
   * The phone of the customer.
   */
  phone?: string | null

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The updatable fields of a customer.
 */
export interface CustomerUpdatableFields {
  /**
   * The company name of the customer.
   */
  company_name?: string | null

  /**
   * The first name of the customer.
   */
  first_name?: string | null

  /**
   * The last name of the customer.
   */
  last_name?: string | null

  /**
   * The email of the customer.
   */
  email?: string | null

  /**
   * The phone of the customer.
   */
  phone?: string | null

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The updatable fields of a customer group.
 */
export interface CustomerGroupUpdatableFields {
  /**
   * The name of the customer group.
   */
  name?: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes to update in the customer group.
 */
export interface UpdateCustomerGroupDTO {
  /**
   * The ID of the customer group.
   */
  id?: string

  /**
   * The name of the customer group.
   */
  name?: string

  /**
   * The IDs of associated customers.
   */
  customer_ids?: string[]

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The customer group to be created.
 */
export interface CreateCustomerGroupDTO {
  /**
   * The name of the customer group.
   */
  name: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType

  /**
   * Who created the customer group. For example,
   * the ID of the user that created the customer group.
   */
  created_by?: string
}

/**
 * The attributes to update in the customer group.
 */
export interface UpdateCustomerGroupDTO {
  /**
   * The ID of the customer group.
   */
  id?: string

  /**
   * The name of the customer group.
   */
  name?: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: MetadataType
}

/**
 * The attributes to update in the customer with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerWithIdDTO extends CustomerUpdatableFields {
  /**
   * The ID of the customer to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the customers matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerWithSelectorDTO {
  /**
   * The filters specifying which customers to update.
   *
   * @since 2.25.8
   */
  selector: FilterableCustomerProps

  /**
   * The attributes to update in the customers.
   *
   * @since 2.25.8
   */
  data: CustomerUpdatableFields
}

/**
 * The attributes to update in the customer group with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerGroupWithIdDTO extends CustomerGroupUpdatableFields {
  /**
   * The ID of the customer group to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the customer groups matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerGroupWithSelectorDTO {
  /**
   * The filters specifying which customer groups to update.
   *
   * @since 2.25.8
   */
  selector: FilterableCustomerGroupProps

  /**
   * The attributes to update in the customer groups.
   *
   * @since 2.25.8
   */
  data: CustomerGroupUpdatableFields
}

/**
 * The attributes to update in the customer address with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerAddressWithIdDTO extends UpdateCustomerAddressDTO {
  /**
   * The ID of the customer address to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the customer addresses matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdateCustomerAddressWithSelectorDTO {
  /**
   * The filters specifying which customer addresses to update.
   *
   * @since 2.25.8
   */
  selector: FilterableCustomerAddressProps

  /**
   * The attributes to update in the customer addresses.
   *
   * @since 2.25.8
   */
  data: UpdateCustomerAddressDTO
}
