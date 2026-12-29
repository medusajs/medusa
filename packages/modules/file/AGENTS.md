# @medusajs/file

File Module (`Modules.FILE`, container key `"file"`). A facade over exactly one File Module Provider (Local, S3, or custom) for uploading, reading, and deleting files. Each uploaded file is recorded in the `Asset` data model, so it can be listed, referenced by the records that use it, and deleted later. The methods are split by what they own:

- **File methods** (`createFiles`, `deleteFiles`, `retrieveFile`, ...) own the lifecycle: create, download, delete. They take the provider's file key and return a `FileDTO` (`{ id: <file key>, url, asset }`).
- **Asset methods** (`listAssets`, `updateAssets`, `createAssetReferences`, ...) only read or annotate the record. They take the asset's ID. There is no asset create or delete: the generated `createAssets`, `deleteAssets`, and `softDeleteAssets` throw `NOT_ALLOWED`.

## Using this package

- Registered by default via `defineConfig` as `@medusajs/medusa/file` with `@medusajs/medusa/file-local` (id `local`); on Medusa Cloud with `@medusajs/medusa/file-s3`.
- Overriding the module replaces the default provider:

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-s3",
            id: "s3",
            options: {
              file_url: process.env.S3_FILE_URL,
              access_key_id: process.env.S3_ACCESS_KEY_ID,
              secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
              region: process.env.S3_REGION,
              bucket: process.env.S3_BUCKET,
            },
          },
        ],
      },
    },
  ],
})
```

- Resolve: `container.resolve(Modules.FILE)` (`IFileModuleService`). Prefer `uploadFilesWorkflow` / `deleteFilesWorkflow` from `@medusajs/medusa/core-flows` in routes.

```ts
const fileModule = container.resolve(Modules.FILE)

const { id, url, asset } = await fileModule.createFiles({
  filename: "report.csv",
  mimeType: "text/csv",
  content: Buffer.from(csv).toString("base64"), // base64 string
  access: "private",
})

const file = await fileModule.retrieveFile(id) // url is a presigned download URL
const buffer = await fileModule.getAsBuffer(id)
```

### Service methods (`src/services/file-module-service.ts`)

- `createFiles(data | data[])` -> `{ id, url, asset }`: takes `{ filename, mimeType, content, access?, alt_text?, metadata?, track? }` (`content` is base64, `access` defaults to `private`). Uploads the files, then records them as assets. If an upload or the insert fails, the uploaded files are deleted. Pass `track: false` for temporary files (e.g. import chunks), whose `asset` is `null`
- `deleteFiles(id | ids)`: deletes the files, then hard-deletes their assets. Throws `NOT_ALLOWED` before touching storage if any asset has references, with a message that merchants can read, or if another provider stored it. Keys without an asset are only deleted from storage
- `retrieveFile(id)`, `listFiles({ id })`, `listAndCountFiles({ id })`: return presigned download URLs and the `asset` (`null` if untracked). For an asset stored by another provider, the URL is the asset's if it's public; if it's private, they throw `NOT_ALLOWED`
- `getUploadFileUrls({ filename, mimeType?, access?, size? })`: presigned upload URLs (provider must implement `getPresignedUploadUrl`). `size` is the exact byte length; providers that support it (S3) only accept an upload of that size, others ignore it
- Streams and buffers: `getDownloadStream(id)`, `getAsBuffer(id)`, `getUploadStream({ filename, mimeType, ... })` -> `{ writeStream, promise, url, fileKey }`. Files uploaded through a stream or a presigned URL aren't recorded
- `getProvider()`: the internal `FileProviderService`
- `getActiveProviderId()`: the provider's registered ID, `<identifier>_<id>` (e.g. `s3_s3`, `localfs_local`)

Asset methods:

- `retrieveAsset(id)`, `listAssets(filters)`, `listAndCountAssets(filters)`: read from the database only. `q` searches `filename` and `alt_text`
- `updateAssets({ id, filename?, alt_text?, metadata? } | [])`: any other attribute is ignored. `filename` is a display name; the stored file isn't renamed
- `relocateAssets({ id, url, file_id?, provider_id? } | [])`: the only way to change where an asset's file is. `file_id` and `provider_id` must be passed together. It only updates the row: it never calls the provider or checks the active one, and it doesn't update copies of the URL (such as `product_image.url`). Prefer `rewriteAssetUrlsWorkflow` (the URL changed) or `transferAssetsWorkflow` (move files to the active provider), which do

Asset reference methods (which records use an asset):

- `createAssetReferences({ asset_id, reference, reference_id } | [])`: throws `INVALID_DATA` if a reference already exists, and `NOT_FOUND` if an asset doesn't
- `listAssetReferences(filters)`, `listAndCountAssetReferences(filters)`: filter by `id`, `asset_id`, `reference`, `reference_id`
- `listAssetReferenceCounts({ asset_id })` -> `{ asset_id, reference, count }[]`, in one grouped query. Assets without references have no entry
- `deleteAssetReferences(ids | filters)`: for example, `{ reference: "brand", reference_id: "brand_123" }`. Hard-deletes

```ts
await fileModule.createAssetReferences({
  asset_id: "asset_123",
  reference: "brand", // the data model's name in snake case
  reference_id: "brand_123",
})
```

In workflows, use `createAssetReferencesStep` and `deleteAssetReferencesStep` from `@medusajs/medusa/core-flows`.

`updateAssetsWorkflow` emits `asset.updated` (`AssetWorkflowEvents.UPDATED`) with `{ id }` for each updated asset.

Admin users can unlink any reference from a file (`DELETE /admin/assets/:id/references/:reference_id`, which runs `deleteAssetReferencesWorkflow`). It only deletes the reference, then emits `asset-reference.deleted` (`AssetReferenceWorkflowEvents.DELETED`) with `{ id, asset_id, reference, reference_id }`. Subscribe to it to clean up your own record, such as clearing a brand's logo. The steps don't emit it.

### Data models, links, and events

- `Asset` (table `asset`): `file_id` (provider's file key), `provider_id`, `url`, `filename`, `mime_type`, `size` (bytes), `access`, `alt_text` (translatable), `metadata`. `(file_id, provider_id)` is unique.
- `AssetReference` (table `asset_reference`): `asset_id`, `reference`, `reference_id`. Polymorphic, like `translation` and `rbac_role_assignment`. `(asset_id, reference, reference_id)` is unique. `reference` is the snake-case name of the data model that uses the asset (`product_image`, `brand`), and is shown to merchants in words (`2 product images`).
- `reference: "product_image"` is owned by the product workflows, which keep it in sync with the images' URLs. Don't create or delete those yourself. When one is unlinked from a file in the admin, a core subscriber removes the image from its product.
- Linkables: `asset` (`asset_id`), `assetReference` (`asset_reference_id`), and the virtual `file` (`file_id`), which has no data model.
- Events: `file.asset.created`, `file.asset.updated`, `file.asset.deleted`, `file.asset-reference.created`, `file.asset-reference.deleted`. `createFiles` and `deleteFiles` emit the asset events for tracked files only.
- Custom providers extend `AbstractFileProviderService` from `@medusajs/framework/utils`.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/file.md, https://docs.medusajs.com/resources/infrastructure-modules/file/local.md, https://docs.medusajs.com/resources/infrastructure-modules/file/s3.md

## Architecture

- `src/loaders/providers.ts`: registers each provider as `fs_<identifier>_<id>` (static `identifier` from the provider class, e.g. `localfs`) and appends to `file_providers_identifier`.
- `src/services/file-provider-service.ts`: picks the single container key starting with `fs_` and forwards every call to it. `getIdentifier()` returns that key without the prefix.
- `src/joiner-config.ts`: declares the virtual `File` entity next to the `Asset` and `AssetReference` models.
- The provider is never called inside a transaction. `createFiles` uploads, then records the assets in `createFiles_` (`@InjectTransactionManager`). `deleteFiles` validates, calls the provider, then deletes the assets in `deleteFiles_`, so a provider failure changes nothing and the call can be retried.
- `deleteFiles_` locks the asset rows (`FOR UPDATE`, waiting 3 seconds at most), like the Payment Module does for captures. The foreign key of a new reference waits for that lock, so a reference created while the provider deletes the file is deleted with the asset, and creating one afterwards throws `NOT_FOUND`.

## Development

```bash
yarn build
yarn test                  # src/services/__tests__/file.spec.ts
yarn test:integration      # module.spec.ts; needs Postgres (fixture provider in integration-tests/__fixtures__/providers)
yarn test:integration -t "<test name>"
yarn migration:create      # after changing src/models; needs a local medusa-file database
```

## Gotchas

- Exactly one provider is allowed: `FileProviderService` throws "File module should be initialized with exactly one provider" for zero or several.
- The loader reads `options.providers` (array), but the exported `FileModuleOptions` type declares a singular `provider`. Configure with `providers`.
- `listFiles` / `listAndCountFiles` throw `INVALID_DATA` unless filtered by `id`; use `listAssets` to list by other filters. There is no way to enumerate files that have no asset.
- `createFiles` does not validate MIME types or size (see the TODO in the service).
- `getUploadFileUrls` throws if the provider lacks `getPresignedUploadUrl` or `filename` is missing.
- Switching the provider keeps existing assets, but `deleteFiles` throws `NOT_ALLOWED` for files whose asset's `provider_id` isn't the active provider's, and deletes nothing if any of the passed files mismatch. Changing the provider's `id` in `medusa-config.ts` changes its registered ID too. Use `transferAssetsWorkflow` to move public assets to the active provider.
- `deleteFiles` keeps the assets only if the provider's `delete` throws. If the process stops after the provider call, the assets remain and deleting again removes them. The S3 provider logs delete errors instead of throwing them, so the asset is removed even if the file wasn't.
- The module can't know when a record that uses an asset is deleted. Whoever creates references must delete them with the record, or the asset can never be deleted.
- Uploading a file whose key is already recorded for the provider throws, and the uploaded file is deleted, so the recorded asset is left without its file. The official providers generate unique keys; custom providers must too, or their callers must pass `track: false`.
