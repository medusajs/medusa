import type {
  FileTypes,
  IFileModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  arrayDifference,
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { AssetUrlChange } from "./sync-asset-url-copies"

/**
 * The assets to transfer to the active File Module Provider.
 *
 * @since 2.26.0
 */
export type TransferAssetsStepInput = {
  /**
   * The IDs of the assets.
   */
  ids: string[]
}

/**
 * The transferred assets.
 *
 * @since 2.26.0
 */
export type TransferAssetsStepOutput = {
  /**
   * The updated assets, without those that were already stored by the active provider.
   */
  assets: FileTypes.AssetDTO[]
  /**
   * The changes in the assets' URLs.
   */
  changes: AssetUrlChange[]
}

type TransferAssetsCompensation = {
  uploadedKeys: string[]
  previousLocations: FileTypes.RelocateAssetDTO[]
}

async function listAssetsToTransfer(
  service: IFileModuleService,
  ids: string[]
): Promise<FileTypes.AssetDTO[]> {
  if (!ids.length) {
    return []
  }

  const assets = await service.listAssets({ id: ids }, { take: null })
  const missingIds = arrayDifference(
    ids,
    assets.map((asset) => asset.id)
  )

  if (missingIds.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Assets with ids: ${missingIds.join(", ")} were not found`
    )
  }

  const activeProviderId = service.getActiveProviderId()
  const toTransfer = assets.filter(
    (asset) => asset.provider_id !== activeProviderId
  )
  const privateIds = toTransfer
    .filter((asset) => asset.access === "private")
    .map((asset) => asset.id)

  if (privateIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Private assets can't be transferred, because only the provider that stored their files can read them: ${privateIds.join(
        ", "
      )}`
    )
  }

  return toTransfer
}

async function downloadAsset({ id, url }: FileTypes.AssetDTO): Promise<Buffer> {
  let reason: string

  try {
    // The URL comes from the asset's row and isn't restricted to known hosts. The workflow is meant
    // to be run by an operator from a script, so don't expose it on an API route.
    const response = await fetch(url)

    if (response.ok) {
      return Buffer.from(await response.arrayBuffer())
    }

    reason = `the server responded with status ${response.status}`
  } catch (error) {
    reason = error.cause?.message || error.message
  }

  throw new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    `Failed to download the file of asset ${id} from ${url}: ${reason}`
  )
}

async function deleteUploadedFiles(
  service: IFileModuleService,
  keys: string[]
): Promise<void> {
  if (!keys.length) {
    return
  }

  // A provider may return the key of an existing file (for example, if it uses the filename as the
  // key), so a file that belongs to another asset is kept.
  const owned = await service.listAssets(
    { provider_id: service.getActiveProviderId(), file_id: keys },
    { select: ["id", "file_id"], take: null }
  )
  const orphanedKeys = arrayDifference(
    keys,
    owned.map((asset) => asset.file_id)
  )

  if (orphanedKeys.length) {
    // `deleteFiles` would reject a copy whose key is the same as the original's in the previous provider.
    await service
      .getProvider()
      .delete(orphanedKeys.map((fileKey) => ({ fileKey })))
  }
}

async function cleanUpFailedTransfer(
  container: MedusaContainer,
  service: IFileModuleService,
  keys: string[]
): Promise<void> {
  try {
    await deleteUploadedFiles(service, keys)
  } catch (error) {
    // Only logged, so that the error that made the transfer fail is the one that surfaces.
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Failed to delete uploaded files after their assets couldn't be transferred: ${keys.join(
          ", "
        )}. ${error.message}`
      )
  }
}

export const transferAssetsStepId = "transfer-assets"
/**
 * This step copies the files of the specified assets to the active
 * [File Module Provider](https://docs.medusajs.com/resources/infrastructure-modules/file), and updates
 * the assets' location. Assets that the active provider already stores are skipped.
 *
 * The files are downloaded from the assets' URLs one at a time. The step throws an error if an asset
 * is private or its file can't be downloaded. The previous provider's copies aren't deleted.
 *
 * Records that hold a copy of an asset's URL aren't updated. Pass the returned `changes`
 * to `syncAssetUrlCopiesStep` after it.
 *
 * @since 2.26.0
 *
 * @example
 * const { assets, changes } = transferAssetsStep({
 *   ids: ["asset_123"]
 * })
 */
export const transferAssetsStep = createStep(
  transferAssetsStepId,
  async (data: TransferAssetsStepInput, { container }) => {
    const service = container.resolve<IFileModuleService>(Modules.FILE)
    const toTransfer = await listAssetsToTransfer(service, [
      ...new Set(data.ids),
    ])

    const provider_id = service.getActiveProviderId()
    const uploadedKeys: string[] = []
    const newLocations: FileTypes.RelocateAssetDTO[] = []
    let assets: FileTypes.AssetDTO[]

    try {
      // Sequential, so that only one file is held in memory at a time.
      for (const asset of toTransfer) {
        const content = await downloadAsset(asset)
        const file = await service.createFiles({
          filename: asset.filename,
          mimeType: asset.mime_type,
          content: content.toString("base64"),
          access: asset.access,
          // The existing asset is relocated to the copy, so the copy doesn't need its own.
          track: false,
        })

        uploadedKeys.push(file.id)
        newLocations.push({
          id: asset.id,
          file_id: file.id,
          provider_id,
          url: file.url,
        })
      }

      // Updated together, so that a failure leaves all assets as they were.
      assets = await service.relocateAssets(newLocations)
    } catch (error) {
      // The compensation doesn't receive data when the step itself fails.
      await cleanUpFailedTransfer(container, service, uploadedKeys)
      throw error
    }

    return new StepResponse<
      TransferAssetsStepOutput,
      TransferAssetsCompensation
    >(
      {
        assets,
        changes: toTransfer.map((asset, index) => ({
          asset_id: asset.id,
          previous_url: asset.url,
          url: newLocations[index].url,
        })),
      },
      {
        uploadedKeys,
        previousLocations: toTransfer.map(
          ({ id, file_id, provider_id, url }) => ({
            id,
            file_id,
            provider_id,
            url,
          })
        ),
      }
    )
  },
  async (transferred, { container }) => {
    if (!transferred?.previousLocations.length) {
      return
    }

    const service = container.resolve<IFileModuleService>(Modules.FILE)

    // The assets are restored first, so that they never point to deleted files.
    await service.relocateAssets(transferred.previousLocations)
    await deleteUploadedFiles(service, transferred.uploadedKeys)
  }
)
