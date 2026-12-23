export enum Entities {
  file = "file",
}

// Not part of `Entities`: an asset has no policy resource of its own. It's the record of a file,
// so the routes are guarded with the file's permissions.
const ASSET_ENTITY = "asset"

export const defaultAdminAssetFields = [
  "id",
  "file_id",
  "provider_id",
  "url",
  "filename",
  "mime_type",
  "size",
  "access",
  "alt_text",
  "metadata",
  "created_at",
  "updated_at",
]

export const retrieveTransformQueryConfig = {
  defaults: defaultAdminAssetFields,
  isList: false,
  entity: ASSET_ENTITY,
}

export const listTransformQueryConfig = {
  defaults: defaultAdminAssetFields,
  defaultLimit: 20,
  isList: true,
  entity: ASSET_ENTITY,
}

export const defaultAdminAssetReferenceFields = [
  "id",
  "asset_id",
  "reference",
  "reference_id",
  "created_at",
]

export const listReferencesTransformQueryConfig = {
  defaults: defaultAdminAssetReferenceFields,
  defaultLimit: 50,
  isList: true,
  // Not part of `Entities`: a reference has no policy resource of its own. It's read
  // with the file's permission, which guards the route.
  entity: "asset_reference",
}
