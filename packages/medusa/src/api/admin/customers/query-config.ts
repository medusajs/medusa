export enum Entities {
  customer = "customer",
  customer_address = "customer_address",
  customer_group = "customer_group",
}

export const defaultAdminCustomerFields = [
  "id",
  "company_name",
  "first_name",
  "last_name",
  "email",
  "phone",
  "metadata",
  "has_account",
  "created_by",
  "created_at",
  "updated_at",
  "deleted_at",
]

export const retrieveTransformQueryConfig = {
  defaults: defaultAdminCustomerFields,
  isList: false,
  entity: Entities.customer,
}

export const listTransformQueryConfig = {
  ...retrieveTransformQueryConfig,
  isList: true,
  entity: Entities.customer,
}

export const defaultAdminExportCustomerFields = [
  "id",
  "email",
  "first_name",
  "last_name",
  "company_name",
  "phone",
  "has_account",
  "created_by",
  "created_at",
  "updated_at",
  "metadata",
  "addresses.*",
  "groups.id",
  "groups.name",
  "orders.id",
  "orders.display_id",
  "orders.status",
  "orders.email",
  "orders.currency_code",
  "orders.total",
  "orders.created_at",
]

export const exportTransformQueryConfig = {
  defaults: defaultAdminExportCustomerFields,
  isList: true,
  entity: Entities.customer,
}

export const defaultAdminCustomerAddressFields = [
  "id",
  "address_name",
  "company",
  "customer_id",
  "first_name",
  "last_name",
  "address_1",
  "address_2",
  "city",
  "province",
  "postal_code",
  "country_code",
  "phone",
  "metadata",
  "created_at",
  "updated_at",
]

export const retrieveAddressTransformQueryConfig = {
  defaults: defaultAdminCustomerAddressFields,
  isList: false,
  entity: Entities.customer_address,
}

export const listAddressesTransformQueryConfig = {
  ...retrieveAddressTransformQueryConfig,
  isList: true,
  entity: Entities.customer_address,
}
