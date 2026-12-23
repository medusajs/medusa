import {
  Context,
  CreateFileDTO,
  DAL,
  FileDTO,
  FileTypes,
  FilterableFileProps,
  FindConfig,
  GetUploadFileUrlDTO,
  InferEntityType,
  Logger,
  ModuleJoinerConfig,
  ModulesSdkTypes,
  UploadFileUrlDTO,
} from "@medusajs/framework/types"
import { SqlEntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Readable, Writable } from "stream"

import {
  arrayDifference,
  EmitEvents,
  InjectManager,
  InjectTransactionManager,
  isDefined,
  MedusaContext,
  MedusaError,
  MedusaService,
  pluralize,
  promiseAll,
  removeUndefined,
} from "@medusajs/framework/utils"
import { Asset, AssetReference } from "@models"
import { joinerConfig } from "../joiner-config"
import FileProviderService from "./file-provider-service"

type InjectedDependencies = {
  logger?: Logger
  baseRepository: DAL.RepositoryService
  assetService: ModulesSdkTypes.IMedusaInternalService<typeof Asset>
  assetReferenceService: ModulesSdkTypes.IMedusaInternalService<
    typeof AssetReference
  >
  fileProviderService: FileProviderService
}

type StoredAsset = Pick<
  InferEntityType<typeof Asset>,
  "id" | "file_id" | "provider_id"
>

type AssetToCreate = Pick<
  InferEntityType<typeof Asset>,
  | "file_id"
  | "provider_id"
  | "url"
  | "filename"
  | "mime_type"
  | "size"
  | "access"
> & {
  alt_text?: string | null
  metadata?: Record<string, unknown> | null
}

// Providers accept both base64 and raw content, which they decode by the file's MIME type.
const getContentSize = ({ content, mimeType }: CreateFileDTO): number => {
  const decoded = Buffer.from(content, "base64")

  if (decoded.toString("base64") === content) {
    return decoded.byteLength
  }

  const isText = /^text\/|csv|json|xml/.test(mimeType ?? "")

  return Buffer.byteLength(content, isText ? "utf8" : "latin1")
}

const getReferenceKey = (data: FileTypes.CreateAssetReferenceDTO): string =>
  JSON.stringify([data.asset_id, data.reference, data.reference_id])

// For example: "2 product images, 1 category and 1 brand".
const describeReferenceCounts = (
  counts: FileTypes.AssetReferenceCountDTO[]
): string => {
  const usages = counts.map(({ reference, count }) => {
    const name = reference.replace(/_/g, " ")
    return `${count} ${count === 1 ? name : pluralize(name)}`
  })

  return usages.length === 1
    ? usages[0]
    : `${usages.slice(0, -1).join(", ")} and ${usages[usages.length - 1]}`
}

export default class FileModuleService
  extends MedusaService<{
    Asset: { dto: FileTypes.AssetDTO }
    AssetReference: { dto: FileTypes.AssetReferenceDTO }
  }>({ Asset, AssetReference })
  implements FileTypes.IFileModuleService
{
  protected readonly logger_?: Logger
  protected baseRepository_: DAL.RepositoryService
  protected readonly assetService_: ModulesSdkTypes.IMedusaInternalService<
    typeof Asset
  >
  protected readonly assetReferenceService_: ModulesSdkTypes.IMedusaInternalService<
    typeof AssetReference
  >
  protected readonly fileProviderService_: FileProviderService

  constructor({
    logger,
    baseRepository,
    assetService,
    assetReferenceService,
    fileProviderService,
  }: InjectedDependencies) {
    // @ts-ignore
    super(...arguments)
    this.logger_ = logger
    this.baseRepository_ = baseRepository
    this.assetService_ = assetService
    this.assetReferenceService_ = assetReferenceService
    this.fileProviderService_ = fileProviderService
  }

  __joinerConfig(): ModuleJoinerConfig {
    return joinerConfig
  }

  getProvider() {
    return this.fileProviderService_
  }

  getActiveProviderId(): string {
    return this.fileProviderService_.getIdentifier()
  }

  createFiles(
    data: CreateFileDTO[],
    sharedContext?: Context
  ): Promise<FileDTO[]>
  createFiles(data: CreateFileDTO, sharedContext?: Context): Promise<FileDTO>

  @InjectManager()
  @EmitEvents()
  async createFiles(
    data: CreateFileDTO[] | CreateFileDTO,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileDTO[] | FileDTO> {
    const input = Array.isArray(data) ? data : [data]
    // TODO: Validate file mime type, have config for allowed types
    const uploadedKeys: string[] = []

    try {
      // The provider is called outside of a transaction. It waits for every upload to settle, so that
      // a failed one doesn't leave others untracked.
      const uploaded = await promiseAll(
        input.map(async ({ track, alt_text, metadata, ...file }) => {
          const { key, url } = await this.fileProviderService_.upload(file)
          uploadedKeys.push(key)

          return { key, url }
        })
      )

      const toCreate = input.flatMap((file, index) =>
        file.track === false
          ? []
          : [
              {
                file_id: uploaded[index].key,
                provider_id: this.getActiveProviderId(),
                url: uploaded[index].url,
                filename: file.filename,
                mime_type: file.mimeType,
                size: getContentSize(file),
                // Providers treat a missing access as private.
                access: file.access ?? "private",
                alt_text: file.alt_text,
                metadata: file.metadata,
              },
            ]
      )
      const assets = await this.baseRepository_.serialize<FileTypes.AssetDTO[]>(
        toCreate.length ? await this.createFiles_(toCreate, sharedContext) : []
      )
      const assetsByKey = new Map(
        // Retrieved assets don't have the relation, which is always empty here.
        assets.map(({ references, ...asset }) => [asset.file_id, asset])
      )

      const result = input.map((file, index) => ({
        id: uploaded[index].key,
        url: uploaded[index].url,
        asset:
          file.track === false
            ? null
            : (assetsByKey.get(uploaded[index].key) ?? null),
      }))

      return Array.isArray(data) ? result : result[0]
    } catch (error) {
      await this.deleteUploadedFiles_(uploadedKeys)
      throw error
    }
  }

  /**
   * Records the uploaded files as assets.
   */
  @InjectTransactionManager()
  protected async createFiles_(
    data: AssetToCreate[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof Asset>[]> {
    return await this.assetService_.create(data, sharedContext)
  }

  /**
   * Best-effort removal of files whose assets couldn't be created. It never throws, so that
   * the original error is the one that surfaces.
   */
  protected async deleteUploadedFiles_(keys: string[]): Promise<void> {
    if (!keys.length) {
      return
    }

    try {
      // A provider may return the key of an existing file (for example, if it uses the filename as
      // the key), and that file must outlive the failed creation. The lookup uses its own context,
      // since the caller's transaction may be aborted. If it fails, no asset is known to own the keys.
      const owned = await this.assetService_
        .list(
          { provider_id: this.getActiveProviderId(), file_id: keys },
          { select: ["file_id"], withDeleted: true }
        )
        .catch(() => [])
      const ownedKeys = new Set(owned.map((asset) => asset.file_id))
      const orphanedKeys = keys.filter((key) => !ownedKeys.has(key))

      if (orphanedKeys.length) {
        await this.fileProviderService_.delete(
          orphanedKeys.map((fileKey) => ({ fileKey }))
        )
      }
    } catch (error) {
      this.logger_?.error(
        `Failed to delete uploaded files after their assets couldn't be created: ${keys.join(
          ", "
        )}. ${error.message}`
      )
    }
  }

  getUploadFileUrls(
    data: GetUploadFileUrlDTO[],
    sharedContext?: Context
  ): Promise<UploadFileUrlDTO[]>
  getUploadFileUrls(
    data: GetUploadFileUrlDTO,
    sharedContext?: Context
  ): Promise<UploadFileUrlDTO>

  async getUploadFileUrls(
    data: GetUploadFileUrlDTO[] | GetUploadFileUrlDTO
  ): Promise<UploadFileUrlDTO[] | UploadFileUrlDTO> {
    const input = Array.isArray(data) ? data : [data]

    const result = await Promise.all(
      input.map((file) => this.fileProviderService_.getPresignedUploadUrl(file))
    )

    return Array.isArray(data) ? result : result[0]
  }

  async deleteFiles(ids: string[], sharedContext?: Context): Promise<void>
  async deleteFiles(id: string, sharedContext?: Context): Promise<void>

  @InjectManager()
  @EmitEvents()
  async deleteFiles(
    ids: string[] | string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    const keys = Array.isArray(ids) ? ids : [ids]
    const assetIds = await this.deleteFiles_(keys, sharedContext)

    try {
      // The provider is called outside of the transaction, so that it isn't held until the provider responds.
      await this.fileProviderService_.delete(
        keys.map((fileKey) => ({ fileKey }))
      )
    } catch (error) {
      // The assets remain, so that the deletion can be retried.
      await this.assetService_
        .restore(assetIds, sharedContext)
        .catch((restoreError) =>
          this.logger_?.error(
            `Failed to restore the assets whose files couldn't be deleted: ${assetIds.join(
              ", "
            )}. ${restoreError.message}`
          )
        )
      throw error
    }

    await this.assetService_.delete(assetIds, sharedContext)
  }

  /**
   * Validates that the files can be deleted, and soft-deletes their assets. Once the transaction is
   * committed, no reference to the assets can be created while the provider deletes the files.
   *
   * @returns The IDs of the soft-deleted assets.
   */
  @InjectTransactionManager()
  protected async deleteFiles_(
    keys: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<string[]> {
    // Serializes the deletion with the creation of references to the assets.
    await this.lockAssets_("file_id", keys, sharedContext)

    const assets = [
      ...(await this.getAssetsByFileId_(keys, sharedContext)).values(),
    ]

    if (!assets.length) {
      return []
    }

    await this.validateNotReferenced_(assets, sharedContext)
    this.validateActiveProvider_(assets)

    const assetIds = assets.map((asset) => asset.id)
    await this.assetService_.softDelete(assetIds, sharedContext)

    return assetIds
  }

  @InjectManager()
  async retrieveFile(
    id: string,
    config?: FindConfig<FileDTO>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileDTO> {
    const [file] = await this.retrieveFiles_([id], sharedContext)

    return file
  }

  @InjectManager()
  async listFiles(
    filters?: FilterableFileProps,
    config?: FindConfig<FileDTO>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileDTO[]> {
    if (!filters?.id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Listing of files is only supported when filtering by ID."
      )
    }

    return await this.retrieveFiles_(
      Array.isArray(filters.id) ? filters.id : [filters.id],
      sharedContext
    )
  }

  @InjectManager()
  async listAndCountFiles(
    filters?: FilterableFileProps,
    config?: FindConfig<FileDTO>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<[FileDTO[], number]> {
    const files = await this.listFiles(filters, config, sharedContext)

    return [files, files.length]
  }

  protected async retrieveFiles_(
    keys: string[],
    sharedContext: Context
  ): Promise<FileDTO[]> {
    const assetsByKey = await this.getAssetsByFileId_(keys, sharedContext)

    return await Promise.all(
      keys.map(async (id) => {
        const asset = assetsByKey.get(id) ?? null

        return { id, url: await this.getDownloadUrl_(id, asset), asset }
      })
    )
  }

  protected async getDownloadUrl_(
    key: string,
    asset: FileTypes.AssetDTO | null
  ): Promise<string> {
    if (asset && asset.provider_id !== this.getActiveProviderId()) {
      if (asset.access === "public") {
        return asset.url
      }

      this.validateActiveProvider_([asset])
    }

    return await this.fileProviderService_.getPresignedDownloadUrl({
      fileKey: key,
    })
  }

  /**
   * Different providers may use the same key, in which case the file is the active provider's.
   */
  protected async getAssetsByFileId_(
    keys: string[],
    sharedContext: Context
  ): Promise<Map<string, FileTypes.AssetDTO>> {
    const assets = await this.baseRepository_.serialize<FileTypes.AssetDTO[]>(
      await this.assetService_.list(
        { file_id: keys },
        { order: { filename: "ASC", id: "ASC" } },
        sharedContext
      )
    )
    const activeProviderId = this.getActiveProviderId()
    const activeKeys = new Set(
      assets
        .filter((asset) => asset.provider_id === activeProviderId)
        .map((asset) => asset.file_id)
    )

    return new Map(
      assets
        .filter(
          (asset) =>
            asset.provider_id === activeProviderId ||
            !activeKeys.has(asset.file_id)
        )
        .map((asset) => [asset.file_id, asset])
    )
  }

  /**
   * Get the file contents as a readable stream.
   *
   * @example
   * const stream = await fileModuleService.getAsStream("file_123")
   * writeable.pipe(stream)
   */
  getDownloadStream(id: string): Promise<Readable> {
    return this.fileProviderService_.getDownloadStream({ fileKey: id })
  }

  /**
   * Get the file contents as a Node.js Buffer
   *
   * @example
   * const contents = await fileModuleService.getAsBuffer("file_123")
   * contents.toString('utf-8')
   */
  getAsBuffer(id: string): Promise<Buffer> {
    return this.fileProviderService_.getAsBuffer({ fileKey: id })
  }

  /**
   * Get a writeable stream to upload a file.
   *
   * @example
   * const { writeStream, promise } = await fileModuleService.getUploadStream({
   *   filename: "test.csv",
   *   mimeType: "text/csv",
   * })
   *
   * stream.pipe(writeStream)
   * const result = await promise
   */
  getUploadStream(data: FileTypes.ProviderUploadStreamDTO): Promise<{
    writeStream: Writable
    promise: Promise<FileTypes.ProviderFileResultDTO>
    url: string
    fileKey: string
  }> {
    return this.fileProviderService_.getUploadStream(data)
  }

  // The base service generates `createAssets` and `deleteAssets`, which would only change the rows and leave
  // files without a record in storage. So, they're disabled in favor of the file methods.
  // @ts-expect-error
  async createAssets(): Promise<never> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Assets can't be created directly. Use createFiles instead, which uploads the file and creates its asset."
    )
  }

  // @ts-expect-error
  async deleteAssets(): Promise<never> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Assets can't be deleted directly. Use deleteFiles with the asset's file_id instead, which deletes the file and its asset."
    )
  }

  // @ts-expect-error
  updateAssets(
    data: FileTypes.UpdateAssetDTO[],
    sharedContext?: Context
  ): Promise<FileTypes.AssetDTO[]>
  // @ts-expect-error
  updateAssets(
    data: FileTypes.UpdateAssetDTO,
    sharedContext?: Context
  ): Promise<FileTypes.AssetDTO>

  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async updateAssets(
    data: FileTypes.UpdateAssetDTO | FileTypes.UpdateAssetDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileTypes.AssetDTO | FileTypes.AssetDTO[]> {
    const input = Array.isArray(data) ? data : [data]

    // The other attributes describe the stored file, so they're dropped if passed.
    const toUpdate = input.map(({ id, filename, alt_text, metadata }) =>
      removeUndefined({ id, filename, alt_text, metadata })
    )

    const assets = await this.assetService_.update(toUpdate, sharedContext)
    const serialized =
      await this.baseRepository_.serialize<FileTypes.AssetDTO[]>(assets)

    return Array.isArray(data) ? serialized : serialized[0]
  }

  relocateAssets(
    data: FileTypes.RelocateAssetDTO[],
    sharedContext?: Context
  ): Promise<FileTypes.AssetDTO[]>
  relocateAssets(
    data: FileTypes.RelocateAssetDTO,
    sharedContext?: Context
  ): Promise<FileTypes.AssetDTO>

  @InjectManager()
  @EmitEvents()
  async relocateAssets(
    data: FileTypes.RelocateAssetDTO | FileTypes.RelocateAssetDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileTypes.AssetDTO | FileTypes.AssetDTO[]> {
    const input = Array.isArray(data) ? data : [data]

    const incomplete = input.filter(
      ({ file_id, provider_id }) =>
        isDefined(file_id) !== isDefined(provider_id)
    )

    if (incomplete.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `file_id and provider_id must be passed together to relocate the following assets: ${incomplete
          .map((asset) => asset.id)
          .join(", ")}`
      )
    }

    // The provider isn't validated, since the previous one may no longer be configured.
    const toUpdate = input.map(({ id, url, file_id, provider_id }) =>
      removeUndefined({ id, url, file_id, provider_id })
    )

    const assets = await this.assetService_.update(toUpdate, sharedContext)
    const serialized =
      await this.baseRepository_.serialize<FileTypes.AssetDTO[]>(assets)

    return Array.isArray(data) ? serialized : serialized[0]
  }

  // @ts-expect-error
  createAssetReferences(
    data: FileTypes.CreateAssetReferenceDTO[],
    sharedContext?: Context
  ): Promise<FileTypes.AssetReferenceDTO[]>
  // @ts-expect-error
  createAssetReferences(
    data: FileTypes.CreateAssetReferenceDTO,
    sharedContext?: Context
  ): Promise<FileTypes.AssetReferenceDTO>

  @InjectManager()
  @EmitEvents()
  // @ts-expect-error
  async createAssetReferences(
    data:
      FileTypes.CreateAssetReferenceDTO | FileTypes.CreateAssetReferenceDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileTypes.AssetReferenceDTO | FileTypes.AssetReferenceDTO[]> {
    const input = Array.isArray(data) ? data : [data]

    const references = await this.createAssetReferences_(input, sharedContext)
    const serialized =
      await this.baseRepository_.serialize<FileTypes.AssetReferenceDTO[]>(
        references
      )

    return Array.isArray(data) ? serialized : serialized[0]
  }

  @InjectTransactionManager()
  protected async createAssetReferences_(
    data: FileTypes.CreateAssetReferenceDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof AssetReference>[]> {
    if (!data.length) {
      return []
    }

    const assetIds = [...new Set(data.map((reference) => reference.asset_id))]
    const missingIds = arrayDifference(
      assetIds,
      await this.lockAssets_("id", assetIds, sharedContext)
    )

    if (missingIds.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Assets with ids: ${missingIds.join(", ")} were not found`
      )
    }

    const references = await this.assetReferenceService_.list(
      {
        asset_id: assetIds,
        reference: [...new Set(data.map(({ reference }) => reference))],
        reference_id: [...new Set(data.map((r) => r.reference_id))],
      },
      {},
      sharedContext
    )
    const existingKeys = new Set(references.map(getReferenceKey))
    const toCreate = new Map(
      data
        .map((reference) => [getReferenceKey(reference), reference] as const)
        .filter(([key]) => !existingKeys.has(key))
    )

    const created = toCreate.size
      ? await this.assetReferenceService_.create(
          [...toCreate.values()],
          sharedContext
        )
      : []
    const referencesByKey = new Map(
      [...references, ...created].map((r) => [getReferenceKey(r), r])
    )

    return data.map((r) => referencesByKey.get(getReferenceKey(r))!)
  }

  @InjectManager()
  async listAssetReferenceCounts(
    filters: FileTypes.AssetReferenceCountFilters,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileTypes.AssetReferenceCountDTO[]> {
    const assetIds = Array.isArray(filters.asset_id)
      ? filters.asset_id
      : [filters.asset_id]

    if (!assetIds.length) {
      return []
    }

    const manager = (sharedContext.transactionManager ??
      sharedContext.manager) as SqlEntityManager

    return await manager.execute<FileTypes.AssetReferenceCountDTO[]>(
      `SELECT asset_id, reference, COUNT(*)::int AS count
       FROM asset_reference
       WHERE asset_id IN (${assetIds.map(() => "?").join(", ")})
         AND deleted_at IS NULL
       GROUP BY asset_id, reference
       ORDER BY asset_id, count DESC, reference`,
      assetIds
    )
  }

  /**
   * Locks assets until the end of the transaction, and returns the IDs of those that exist. It serializes
   * the creation of references to an asset with its deletion, whose assets are no longer found afterwards.
   */
  protected async lockAssets_(
    column: "id" | "file_id",
    values: string[],
    sharedContext: Context
  ): Promise<string[]> {
    // Outside of a transaction, the lock would be released immediately.
    const knex = (
      sharedContext.transactionManager as SqlEntityManager | undefined
    )?.getTransactionContext()

    if (!knex) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Assets can only be locked inside a transaction"
      )
    }

    // The order is stable to avoid deadlocks.
    const rows = await knex("asset")
      .whereIn(column, values)
      .whereNull("deleted_at")
      .orderBy("id")
      .forUpdate()
      .select("id")

    return rows.map((row) => row.id)
  }

  /**
   * The references state which records use an asset, so deleting its file would break them.
   */
  protected async validateNotReferenced_(
    assets: Pick<InferEntityType<typeof Asset>, "id" | "filename">[],
    sharedContext: Context
  ): Promise<void> {
    const counts = await this.listAssetReferenceCounts(
      { asset_id: assets.map((asset) => asset.id) },
      sharedContext
    )

    if (!counts.length) {
      return
    }

    const messages = assets.flatMap(({ id, filename }) => {
      const assetCounts = counts.filter((count) => count.asset_id === id)

      return assetCounts.length
        ? `The file "${filename}" can't be deleted because it's used by ${describeReferenceCounts(
            assetCounts
          )}. Remove it from them first.`
        : []
    })

    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, messages.join(" "))
  }

  /**
   * The module has access only to the files of its configured provider, so a file
   * stored by another provider can't be downloaded or deleted.
   */
  protected validateActiveProvider_(assets: StoredAsset[]): void {
    const activeProviderId = this.getActiveProviderId()
    const mismatched = assets.filter(
      (asset) => asset.provider_id !== activeProviderId
    )

    if (!mismatched.length) {
      return
    }

    const details = mismatched
      .map((asset) => `${asset.id} (stored by ${asset.provider_id})`)
      .join(", ")

    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `The active file provider is ${activeProviderId}, so it can't access the files of the following assets: ${details}`
    )
  }
}
