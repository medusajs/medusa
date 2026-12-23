export enum Entities {
  inventory_item = "inventory_item",
  inventory_level = "inventory_level",
}

// eslint-disable-next-line max-len
export const defaultAdminLocationLevelFields = [
  "id",
  "inventory_item_id",
  "location_id",
  "stocked_quantity",
  "reserved_quantity",
  "incoming_quantity",
  "available_quantity",
  "metadata",
  "created_at",
  "updated_at",
]

export const defaultAdminInventoryItemFields = [
  "id",
  "sku",
  "title",
  "description",
  "thumbnail",
  "origin_country",
  "hs_code",
  "requires_shipping",
  "mid_code",
  "material",
  "unit_of_measure",
  "weight",
  "length",
  "height",
  "width",
  "metadata",
  "reserved_quantity",
  "stocked_quantity",
  "created_at",
  "updated_at",
  "*location_levels",
]

export const retrieveTransformQueryConfig = {
  defaults: defaultAdminInventoryItemFields,
  isList: false,
  entity: Entities.inventory_item,
}

export const retrieveLocationLevelsTransformQueryConfig = {
  defaults: defaultAdminLocationLevelFields,
  isList: false,
  entity: Entities.inventory_level,
}

export const listLocationLevelsTransformQueryConfig = {
  ...retrieveLocationLevelsTransformQueryConfig,
  isList: true,
  entity: Entities.inventory_level,
}

export const listTransformQueryConfig = {
  ...retrieveTransformQueryConfig,
  isList: true,
  entity: Entities.inventory_item,
}

export const exportTransformQueryConfig = {
  ...listTransformQueryConfig,
  defaults: [
    ...defaultAdminInventoryItemFields,
    "variants.id",
    "variants.title",
    "variants.barcode",
    "variants.ean",
    "variants.upc",
  ],
}
