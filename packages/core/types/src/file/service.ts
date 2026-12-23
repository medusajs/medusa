import type { Writable } from "stream"
import { Readable } from "stream"
import { FindConfig } from "../common"
import { IModuleService } from "../modules-sdk"
import { Context } from "../shared-context"
import {
  AssetDTO,
  AssetReferenceCountDTO,
  AssetReferenceCountFilters,
  AssetReferenceDTO,
  FileDTO,
  FilterableAssetProps,
  FilterableAssetReferenceProps,
  FilterableFileProps,
  UploadFileUrlDTO,
} from "./common"
import {
  CreateAssetReferenceDTO,
  CreateFileDTO,
  GetUploadFileUrlDTO,
  RelocateAssetDTO,
  UpdateAssetDTO,
} from "./mutations"
import {
  IFileProvider,
  ProviderFileResultDTO,
  ProviderUploadStreamDTO,
} from "./provider"

export interface IFileModuleService extends IModuleService {
  /**
   * This method returns the service of the configured File Module Provider in `medusa-config.ts`. This is useful
   * if you want to execute custom methods defined in the provider's service or you need direct access to it.
   *
   * @returns {IFileProvider} An instance of the File Module Provider's service.
   *
   * @example
   * const s3ProviderService = fileModuleService.getProvider()
   * // TODO: perform custom actions with the provider
   */
  getProvider(): IFileProvider

  /**
   * This method returns the ID that the configured File Module Provider is registered with. It's made up of
   * the provider's identifier and the `id` set in `medusa-config.ts`. Compare it with an asset's `provider_id`
   * to check whether the asset's file can be downloaded or deleted.
   *
   * @since 2.26.0
   *
   * @returns {string} The registered ID of the File Module Provider.
   *
   * @example
   * const providerId = fileModuleService.getActiveProviderId() // "s3_s3"
   */
  getActiveProviderId(): string

  /**
   * This method uploads files to the designated file storage system, and records each of them as an asset unless its
   * `track` property is `false`. If a file can't be uploaded or recorded, the uploaded files are deleted.
   *
   * @param {CreateFileDTO[]} data - The files to be created.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<FileDTO[]>} The created files and their assets, in the same order as the passed data.
   *
   * @example
   * const [file] = await fileModuleService.createFiles([{
   *   filename: "product.png",
   *   mimeType: "image/png",
   *   content: "somecontent" // base64 string
   * }])
   */
  createFiles(
    data: CreateFileDTO[],
    sharedContext?: Context
  ): Promise<FileDTO[]>

  /**
   * This method uploads a file to the designated file storage system, and records it as an asset unless its
   * `track` property is `false`. If the file can't be recorded, it's deleted from the storage.
   *
   * @param {CreateFileDTO} data - The file to be created.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<FileDTO>} The created file and its asset.
   *
   * @example
   * const file = await fileModuleService.createFiles({
   *   filename: "product.png",
   *   mimeType: "image/png",
   *   content: "somecontent" // base64 string
   * })
   */

  createFiles(data: CreateFileDTO, sharedContext?: Context): Promise<FileDTO>

  /**
   * This method gets the upload URL for a file.
   *
   * @param {GetUploadFileUrlDTO} data - The file information to get the upload URL for.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<UploadFileUrlDTO>} The upload URL for the file.
   *
   * @example
   * const uploadInfo = await fileModuleService.getUploadFileUrls({
   *   filename: "product.png",
   *   mimeType: "image/png",
   * })
   */

  getUploadFileUrls(
    data: GetUploadFileUrlDTO,
    sharedContext?: Context
  ): Promise<UploadFileUrlDTO>

  /**
   * This method uploads files to the designated file storage system.
   *
   * @param {GetUploadFileUrlDTO[]} data - The file information to get the upload URL for.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<UploadFileUrlDTO[]>} The upload URLs for the files.
   *
   * @example
   * const [uploadInfo] = await fileModuleService.getUploadFileUrls([{
   *   filename: "product.png",
   *   mimeType: "image/png",
   * }])
   */
  getUploadFileUrls(
    data: GetUploadFileUrlDTO[],
    sharedContext?: Context
  ): Promise<UploadFileUrlDTO[]>

  /**
   * This method permanently deletes files by their IDs, along with the assets that record them. Files that aren't recorded
   * are only deleted from the storage.
   *
   * It throws an error, without deleting anything, if a file's asset has references or if it was stored by a File Module Provider
   * other than the configured one. If the provider fails to delete the files, the assets are kept so that you can retry.
   *
   * @param {string[]} ids - The IDs of the files.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<void>} Resolves when the files are deleted successfully.
   *
   * @example
   * await fileModuleService.deleteFiles(["file_123"])
   */
  deleteFiles(ids: string[], sharedContext?: Context): Promise<void>

  /**
   * This method permanently deletes a file by its ID, along with the asset that records it. A file that isn't recorded
   * is only deleted from the storage.
   *
   * It throws an error, without deleting anything, if the file's asset has references or if it was stored by a File Module Provider
   * other than the configured one. If the provider fails to delete the file, the asset is kept so that you can retry.
   *
   * @param {string} id - The ID of the file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<void>} Resolves when the file is deleted successfully.
   *
   * @example
   * await fileModuleService.deleteFiles("file_123")
   */
  deleteFiles(id: string, sharedContext?: Context): Promise<void>

  /**
   * This method retrieves a file with a downloadable URL by its ID, along with the asset that records it.
   *
   * If the file's asset was stored by a File Module Provider other than the configured one, the URL is the asset's
   * if it's public. Otherwise, an error is thrown.
   *
   * @param {string} id - The ID of the file.
   * @param {FindConfig<FileDTO>} config - The configurations determining how the file is retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with a file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<FileDTO>} The retrieved file.
   *
   * @example
   * const file = await fileModuleService.retrieveFile("file_123")
   */
  retrieveFile(
    id: string,
    config?: FindConfig<FileDTO>,
    sharedContext?: Context
  ): Promise<FileDTO>

  /**
   * This method is used to list files with downloadable URLs, along with the assets that record them. It only supports
   * filtering by ID. To list files by other filters, use {@link listAssets}.
   *
   * If a file's asset was stored by a File Module Provider other than the configured one, the URL is the asset's
   * if it's public. Otherwise, an error is thrown.
   *
   * @param {FilterableFileProps} filters - The filters to apply on the retrieved files.
   * @param {FindConfig<FileDTO>} config -
   * The configurations determining how the files are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with a file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<FileDTO[]>} The list of files.
   *
   * @example
   * const files = await fileModuleService.listFiles({ id: ["file_123", "file_456"] })
   */
  listFiles(
    filters?: FilterableFileProps,
    config?: FindConfig<FileDTO>,
    sharedContext?: Context
  ): Promise<FileDTO[]>

  /**
   * This method is used to list files with downloadable URLs and their count, along with the assets that record them. It only
   * supports filtering by ID. To list files by other filters, use {@link listAndCountAssets}.
   *
   * If a file's asset was stored by a File Module Provider other than the configured one, the URL is the asset's
   * if it's public. Otherwise, an error is thrown.
   *
   * @param {FilterableFileProps} filters - The filters to apply on the retrieved files.
   * @param {FindConfig<FileDTO>} config -
   * The configurations determining how the files are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with a file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<[FileDTO[], number]>} The list of files and their count.
   *
   * @example
   * const [files] = await fileModuleService.listAndCountFiles({ id: "file_123" })
   */
  listAndCountFiles(
    filters?: FilterableFileProps,
    config?: FindConfig<FileDTO>,
    sharedContext?: Context
  ): Promise<[FileDTO[], number]>

  /**
   * This method retrieves a file by its ID and returns a stream to download the file. Under the hood, it will use the
   * file provider that was used to upload the file to retrievethe stream.
   *
   * @since 2.8.0
   *
   * @param {string} id - The ID of the file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<Readable>} A readable stream of the file contents.
   *
   * @example
   * const stream = await fileModuleService.getDownloadStream("file_123")
   * writeable.pipe(stream)
   */
  getDownloadStream(id: string, sharedContext?: Context): Promise<Readable>

  /**
   * This method retrieves a file by its ID and returns the file contents as a buffer. Under the hood, it will use the
   * file provider that was used to upload the file to retrieve the buffer.
   *
   * @since 2.8.0
   *
   * @param {string} id - The ID of the file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<Buffer>} A buffer of the file contents.
   *
   * @example
   * const contents = await fileModuleService.getAsBuffer("file_123")
   * contents.toString('utf-8')
   */
  getAsBuffer(id: string, sharedContext?: Context): Promise<Buffer>

  /**
   * Get a writeable stream to upload a file.
   */
  getUploadStream(fileData: ProviderUploadStreamDTO): Promise<{
    writeStream: Writable
    promise: Promise<ProviderFileResultDTO>
    url: string
    fileKey: string
  }>

  /**
   * This method retrieves an asset by its ID.
   *
   * @since 2.26.0
   *
   * @param {string} id - The ID of the asset.
   * @param {FindConfig<AssetDTO>} config - The configurations determining how the asset is retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with an asset.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO>} The retrieved asset.
   *
   * @example
   * const asset = await fileModuleService.retrieveAsset("asset_123")
   */
  retrieveAsset(
    id: string,
    config?: FindConfig<AssetDTO>,
    sharedContext?: Context
  ): Promise<AssetDTO>

  /**
   * This method retrieves a list of assets based on optional filters and configuration.
   *
   * @since 2.26.0
   *
   * @param {FilterableAssetProps} filters - The filters to apply on the retrieved assets.
   * @param {FindConfig<AssetDTO>} config - The configurations determining how the assets are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with an asset.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO[]>} The list of assets.
   *
   * @example
   * const assets = await fileModuleService.listAssets({
   *   mime_type: "image/png",
   * })
   */
  listAssets(
    filters?: FilterableAssetProps,
    config?: FindConfig<AssetDTO>,
    sharedContext?: Context
  ): Promise<AssetDTO[]>

  /**
   * This method retrieves a paginated list of assets along with the total count of available assets satisfying the provided filters.
   *
   * @since 2.26.0
   *
   * @param {FilterableAssetProps} filters - The filters to apply on the retrieved assets.
   * @param {FindConfig<AssetDTO>} config - The configurations determining how the assets are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with an asset.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<[AssetDTO[], number]>} The list of assets along with their total count.
   *
   * @example
   * const [assets, count] = await fileModuleService.listAndCountAssets(
   *   {},
   *   { take: 20, skip: 0 }
   * )
   */
  listAndCountAssets(
    filters?: FilterableAssetProps,
    config?: FindConfig<AssetDTO>,
    sharedContext?: Context
  ): Promise<[AssetDTO[], number]>

  /**
   * This method updates existing assets. Only the filename, alternative text, and metadata can be updated. Any other
   * attribute is ignored.
   *
   * @since 2.26.0
   *
   * @param {UpdateAssetDTO[]} data - The attributes to update in the assets.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO[]>} The updated assets.
   *
   * @example
   * const [asset] = await fileModuleService.updateAssets([{
   *   id: "asset_123",
   *   alt_text: "A blue shirt",
   * }])
   */
  updateAssets(
    data: UpdateAssetDTO[],
    sharedContext?: Context
  ): Promise<AssetDTO[]>

  /**
   * This method updates an existing asset. Only the filename, alternative text, and metadata can be updated. Any other
   * attribute is ignored.
   *
   * @since 2.26.0
   *
   * @param {UpdateAssetDTO} data - The attributes to update in the asset.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO>} The updated asset.
   *
   * @example
   * const asset = await fileModuleService.updateAssets({
   *   id: "asset_123",
   *   alt_text: "A blue shirt",
   * })
   */
  updateAssets(data: UpdateAssetDTO, sharedContext?: Context): Promise<AssetDTO>

  /**
   * This method changes where the files of existing assets are located. Use it after the files' URLs change, or after you
   * copy the files to another File Module Provider. It only updates the assets: it doesn't move the files or check that they exist.
   *
   * Records that hold a copy of an asset's URL, such as product images, aren't updated. To update them too, use the
   * `rewriteAssetUrlsWorkflow` or `transferAssetsWorkflow` instead.
   *
   * @since 2.26.0
   *
   * @param {RelocateAssetDTO[]} data - The new locations of the assets' files.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO[]>} The updated assets.
   *
   * @example
   * const [asset] = await fileModuleService.relocateAssets([{
   *   id: "asset_123",
   *   url: "https://cdn.example.com/product.png",
   * }])
   */
  relocateAssets(
    data: RelocateAssetDTO[],
    sharedContext?: Context
  ): Promise<AssetDTO[]>

  /**
   * This method changes where the file of an existing asset is located. Use it after the file's URL changes, or after you
   * copy the file to another File Module Provider. It only updates the asset: it doesn't move the file or check that it exists.
   *
   * Records that hold a copy of the asset's URL, such as product images, aren't updated. To update them too, use the
   * `rewriteAssetUrlsWorkflow` or `transferAssetsWorkflow` instead.
   *
   * @since 2.26.0
   *
   * @param {RelocateAssetDTO} data - The new location of the asset's file.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetDTO>} The updated asset.
   *
   * @example
   * const asset = await fileModuleService.relocateAssets({
   *   id: "asset_123",
   *   file_id: "product.png",
   *   provider_id: "s3_s3",
   *   url: "https://bucket.example.com/product.png",
   * })
   */
  relocateAssets(
    data: RelocateAssetDTO,
    sharedContext?: Context
  ): Promise<AssetDTO>

  /**
   * This method records that other records use assets, which prevents the assets from being deleted. If a reference already exists,
   * the existing one is returned.
   *
   * The module doesn't know when the record that uses an asset is deleted. So, delete the record's references yourself
   * using {@link deleteAssetReferences}.
   *
   * @since 2.26.0
   *
   * @param {CreateAssetReferenceDTO[]} data - The asset references to be created.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetReferenceDTO[]>} The created or existing asset references, in the same order as the passed data.
   *
   * @example
   * const [reference] = await fileModuleService.createAssetReferences([{
   *   asset_id: "asset_123",
   *   reference: "brand",
   *   reference_id: "brand_123",
   * }])
   */
  createAssetReferences(
    data: CreateAssetReferenceDTO[],
    sharedContext?: Context
  ): Promise<AssetReferenceDTO[]>

  /**
   * This method records that another record uses an asset, which prevents the asset from being deleted. If the reference already exists,
   * the existing one is returned.
   *
   * The module doesn't know when the record that uses the asset is deleted. So, delete the record's references yourself
   * using {@link deleteAssetReferences}.
   *
   * @since 2.26.0
   *
   * @param {CreateAssetReferenceDTO} data - The asset reference to be created.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetReferenceDTO>} The created or existing asset reference.
   *
   * @example
   * const reference = await fileModuleService.createAssetReferences({
   *   asset_id: "asset_123",
   *   reference: "brand",
   *   reference_id: "brand_123",
   * })
   */
  createAssetReferences(
    data: CreateAssetReferenceDTO,
    sharedContext?: Context
  ): Promise<AssetReferenceDTO>

  /**
   * This method retrieves a list of asset references based on optional filters and configuration.
   *
   * @since 2.26.0
   *
   * @param {FilterableAssetReferenceProps} filters - The filters to apply on the retrieved asset references.
   * @param {FindConfig<AssetReferenceDTO>} config - The configurations determining how the asset references are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with an asset reference.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetReferenceDTO[]>} The list of asset references.
   *
   * @example
   * const references = await fileModuleService.listAssetReferences({
   *   reference: "brand",
   *   reference_id: "brand_123",
   * })
   */
  listAssetReferences(
    filters?: FilterableAssetReferenceProps,
    config?: FindConfig<AssetReferenceDTO>,
    sharedContext?: Context
  ): Promise<AssetReferenceDTO[]>

  /**
   * This method retrieves a paginated list of asset references along with the total count of available asset references satisfying the provided filters.
   *
   * @since 2.26.0
   *
   * @param {FilterableAssetReferenceProps} filters - The filters to apply on the retrieved asset references.
   * @param {FindConfig<AssetReferenceDTO>} config - The configurations determining how the asset references are retrieved. Its properties, such as `select` or `relations`, accept the
   * attributes or relations associated with an asset reference.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<[AssetReferenceDTO[], number]>} The list of asset references along with their total count.
   *
   * @example
   * const [references, count] = await fileModuleService.listAndCountAssetReferences(
   *   { asset_id: "asset_123" },
   *   { take: 20, skip: 0 }
   * )
   */
  listAndCountAssetReferences(
    filters?: FilterableAssetReferenceProps,
    config?: FindConfig<AssetReferenceDTO>,
    sharedContext?: Context
  ): Promise<[AssetReferenceDTO[], number]>

  /**
   * This method counts how many records of each data model use the specified assets. Data models that don't use an asset
   * are omitted, so an asset without references has no counts.
   *
   * @since 2.26.0
   *
   * @param {AssetReferenceCountFilters} filters - The assets to count the references of.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<AssetReferenceCountDTO[]>} The number of references per asset and data model.
   *
   * @example
   * const counts = await fileModuleService.listAssetReferenceCounts({
   *   asset_id: ["asset_123", "asset_321"],
   * })
   * // [{ asset_id: "asset_123", reference: "product_image", count: 2 }]
   */
  listAssetReferenceCounts(
    filters: AssetReferenceCountFilters,
    sharedContext?: Context
  ): Promise<AssetReferenceCountDTO[]>

  /**
   * This method permanently deletes asset references, either by their IDs or by filters. The assets aren't deleted. Call it when
   * a record stops using its assets, or when the record is deleted. If there are no matching references, it does nothing.
   *
   * @since 2.26.0
   *
   * @param {string | string[] | FilterableAssetReferenceProps | FilterableAssetReferenceProps[]} idsOrSelector - The IDs of the asset references, or the filters that
   * specify which ones to delete. If you pass multiple filters, the references that match any of them are deleted.
   * @param {Context} sharedContext - A context used to share resources, such as transaction manager, between the application and the module.
   * @returns {Promise<void>} Resolves when the asset references are deleted successfully.
   *
   * @example
   * To delete all references of a record:
   *
   * ```ts
   * await fileModuleService.deleteAssetReferences({
   *   reference: "brand",
   *   reference_id: "brand_123",
   * })
   * ```
   *
   * To delete references by their IDs:
   *
   * ```ts
   * await fileModuleService.deleteAssetReferences(["assetref_123"])
   * ```
   */
  deleteAssetReferences(
    idsOrSelector:
      | string
      | string[]
      | FilterableAssetReferenceProps
      | FilterableAssetReferenceProps[],
    sharedContext?: Context
  ): Promise<void>
}
