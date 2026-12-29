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
  deduplicate,
  EmitEvents,
  InjectManager,
  InjectTransactionManager,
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
    const uploaded: FileTypes.ProviderFileResultDTO[] = []
    let assets: InferEntityType<typeof Asset>[] = []

    try {
      // The provider is called outside of a transaction. Every upload settles before a failure is
      // thrown, so that the files that were uploaded can be deleted.
      await promiseAll(
        input.map(async ({ track, alt_text, metadata, ...file }, index) => {
          uploaded[index] = await this.fileProviderService_.upload(file)
        })
      )

      if (input.some((file) => file.track !== false)) {
        assets = await this.createFiles_(input, uploaded, sharedContext)
      }
    } catch (error) {
      const files = Object.values(uploaded).map(({ key }) => ({ fileKey: key }))

      if (files.length) {
        // Best effort, so that the original error is the one that surfaces.
        await this.fileProviderService_
          .delete(files)
          .catch((deleteError) =>
            this.logger_?.error(
              `Failed to delete the uploaded files after an error: ${deleteError.message}`
            )
          )
      }

      throw error
    }

    const serialized =
      await this.baseRepository_.serialize<FileTypes.AssetDTO[]>(assets)
    const assetsByKey = new Map(
      // Retrieved assets don't have the relation, which is always empty here.
      serialized.map(({ references, ...asset }) => [asset.file_id, asset])
    )
    const result = uploaded.map(({ key, url }) => ({
      id: key,
      url,
      asset: assetsByKey.get(key) ?? null,
    }))

    return Array.isArray(data) ? result : result[0]
  }

  /**
   * Records the uploaded files as assets, except those that aren't tracked.
   */
  @InjectTransactionManager()
  protected async createFiles_(
    data: CreateFileDTO[],
    uploaded: FileTypes.ProviderFileResultDTO[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<InferEntityType<typeof Asset>[]> {
    const providerId = this.getActiveProviderId()
    const toCreate = data.flatMap((file, index) =>
      file.track === false
        ? []
        : [
            {
              file_id: uploaded[index].key,
              provider_id: providerId,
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

    return await this.assetService_.create(toCreate, sharedContext)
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
    // Not filtered by the active provider, so that a file stored by another one isn't taken for an untracked file.
    const assets = await this.listAssets(
      { file_id: keys },
      { order: { filename: "ASC", id: "ASC" } },
      sharedContext
    )

    if (assets.length) {
      const counts = await this.listAssetReferenceCounts(
        { asset_id: assets.map((asset) => asset.id) },
        sharedContext
      )
      const listFormat = new Intl.ListFormat("en-GB", { type: "conjunction" })

      // The references state which records use an asset, so deleting its file would break them.
      const inUse = assets.flatMap(({ id, filename }) => {
        // For example: "2 product images, 1 category and 1 brand".
        const usages = counts
          .filter((count) => count.asset_id === id)
          .map(({ reference, count }) => {
            const name = reference.replace(/_/g, " ")
            return `${count} ${count === 1 ? name : pluralize(name)}`
          })

        return usages.length
          ? `The file "${filename}" can't be deleted because it's used by ${listFormat.format(
              usages
            )}. Remove it from them first.`
          : []
      })

      if (inUse.length) {
        throw new MedusaError(MedusaError.Types.NOT_ALLOWED, inUse.join(" "))
      }

      this.validateActiveProvider_(assets)
    }

    // The provider is called first and outside of a transaction. If it fails, the assets remain and
    // the deletion can be retried.
    await this.fileProviderService_.delete(keys.map((fileKey) => ({ fileKey })))

    if (assets.length) {
      await this.deleteFiles_(
        assets.map((asset) => asset.id),
        sharedContext
      )
    }
  }

  /**
   * Deletes the assets of the deleted files, along with the references that were created while
   * the provider deleted them.
   */
  @InjectTransactionManager()
  protected async deleteFiles_(
    assetIds: string[],
    @MedusaContext() sharedContext: Context = {}
  ): Promise<void> {
    // No reference to the assets can be created until they're deleted.
    await this.lockAssets_(assetIds, sharedContext)

    await this.assetReferenceService_.delete(
      { asset_id: assetIds },
      sharedContext
    )
    await this.assetService_.delete(assetIds, sharedContext)
  }

  @InjectManager()
  async retrieveFile(
    id: string,
    config?: FindConfig<FileDTO>,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<FileDTO> {
    const [file] = await this.listFiles({ id }, config, sharedContext)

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

    const keys = Array.isArray(filters.id) ? filters.id : [filters.id]
    const assets = await this.listAssets({ file_id: keys }, {}, sharedContext)
    const activeProviderId = this.getActiveProviderId()

    return await Promise.all(
      keys.map(async (id) => {
        const asset = assets.find((asset) => asset.file_id === id) ?? null

        if (asset && asset.access !== "public") {
          // A private file that another provider stored can't be downloaded.
          this.validateActiveProvider_([asset])
        }

        // A public file that another provider stored is still served at its recorded URL.
        const url =
          asset && asset.provider_id !== activeProviderId
            ? asset.url
            : await this.fileProviderService_.getPresignedDownloadUrl({
                fileKey: id,
              })

        return { id, url, asset }
      })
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

  // The base service generates `createAssets`, `deleteAssets` and `softDeleteAssets`, which would only change the
  // rows and leave files without a record in storage. So, they're disabled in favor of the file methods.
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
  async softDeleteAssets(): Promise<never> {
    return await this.deleteAssets()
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

    const assetIds = deduplicate(data.map((reference) => reference.asset_id))
    const missingIds = arrayDifference(
      assetIds,
      await this.lockAssets_(assetIds, sharedContext)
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
        reference: deduplicate(data.map(({ reference }) => reference)),
        reference_id: deduplicate(data.map((r) => r.reference_id)),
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
    ids: string[],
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

    // Bounds the wait, so that a contended call fails fast instead of hanging.
    await knex.raw("SET LOCAL lock_timeout = '3s'")
    // The order is stable to avoid deadlocks.
    const rows = await knex("asset")
      .whereIn("id", ids)
      .whereNull("deleted_at")
      .orderBy("id")
      .forUpdate()
      .select("id")

    return rows.map((row) => row.id)
  }

  /**
   * The module has access only to the files of its configured provider, so a file
   * stored by another provider can't be downloaded or deleted.
   */
  protected validateActiveProvider_(
    assets: Pick<FileTypes.AssetDTO, "id" | "provider_id">[]
  ): void {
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
