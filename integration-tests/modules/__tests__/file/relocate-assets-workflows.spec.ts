import {
  createProductsWorkflow,
  rewriteAssetUrlsWorkflow,
  rewriteAssetUrlsWorkflowId,
  RewriteAssetUrlsWorkflowInput,
  transferAssetsWorkflow,
  transferAssetsWorkflowId,
  TransferAssetsWorkflowInput,
  uploadFilesWorkflow,
  UploadFilesWorkflowInput,
} from "@medusajs/core-flows"
import {
  createStep,
  createWorkflow,
  WorkflowData,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  AssetDTO,
  IFileModuleService,
  IProductModuleService,
  MedusaContainer,
} from "@medusajs/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/utils"
import { createServer, Server } from "http"
import { AddressInfo } from "net"

jest.setTimeout(100000)

const OLD_PROVIDER_ID = "s3_old"
type FileInput = UploadFilesWorkflowInput["files"][number]

const OTHER_THUMBNAIL = "https://other.test/thumbnail.png"

const failStep = createStep("fail-after-relocation", async () => {
  throw new Error("Failed on purpose")
})

const rewriteThenFailWorkflow = createWorkflow(
  `${rewriteAssetUrlsWorkflowId}-then-fail`,
  (input: WorkflowData<RewriteAssetUrlsWorkflowInput>) => {
    rewriteAssetUrlsWorkflow.runAsStep({ input })
    failStep()
  }
)

const transferThenFailWorkflow = createWorkflow(
  `${transferAssetsWorkflowId}-then-fail`,
  (input: WorkflowData<TransferAssetsWorkflowInput>) => {
    transferAssetsWorkflow.runAsStep({ input })
    failStep()
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("Asset relocation workflows", () => {
      let container: MedusaContainer
      let service: IFileModuleService
      let productService: IProductModuleService

      // Stands in for the storage of a provider that is no longer configured.
      let oldStorage: Server
      let oldStorageUrl: string
      const oldFiles = new Map<string, Buffer>()

      beforeAll(async () => {
        oldStorage = createServer((req, res) => {
          const file = oldFiles.get(req.url!)
          res.statusCode = file ? 200 : 404
          res.end(file)
        })
        await new Promise<void>((resolve) =>
          oldStorage.listen(0, "127.0.0.1", resolve)
        )
        const { port } = oldStorage.address() as AddressInfo
        oldStorageUrl = `http://127.0.0.1:${port}`
      })

      afterAll(async () => {
        await new Promise((resolve) => oldStorage.close(resolve))
      })

      beforeEach(() => {
        container = getContainer()
        service = container.resolve(Modules.FILE)
        productService = container.resolve(Modules.PRODUCT)
      })

      afterEach(async () => {
        jest.restoreAllMocks()
        oldFiles.clear()

        // Removes the files that the local provider wrote to disk.
        const assets = await service.listAssets({
          provider_id: service.getActiveProviderId(),
        })
        await service.deleteAssetReferences({
          asset_id: assets.map((asset) => asset.id),
        })
        await service.deleteFiles(assets.map((asset) => asset.file_id))
      })

      const createAsset = async (
        data: Partial<FileInput> = {}
      ): Promise<AssetDTO> => {
        const { result } = await uploadFilesWorkflow(container).run({
          input: {
            files: [
              {
                filename: "shirt.png",
                mimeType: "image/png",
                content: Buffer.from("shirt").toString("base64"),
                access: "public",
                ...data,
              },
            ],
          },
        })
        // Workflow results have serialized dates, unlike the service's.
        return await service.retrieveAsset(result[0].asset!.id)
      }

      // The original file is deleted, so the old storage has the only copy.
      const createAssetInOldProvider = async (
        key: string,
        content: Buffer | null,
        data: Partial<FileInput> = {}
      ): Promise<AssetDTO> => {
        const asset = await createAsset(data)
        // Only the file, since the asset is kept.
        await service.getProvider().delete({ fileKey: asset.file_id })

        if (content) {
          oldFiles.set(`/${key}`, content)
        }

        return await service.relocateAssets({
          id: asset.id,
          file_id: key,
          provider_id: OLD_PROVIDER_ID,
          url: `${oldStorageUrl}/${key}`,
        })
      }

      const createProduct = async (
        asset: AssetDTO,
        thumbnail: string = asset.url
      ): Promise<string> => {
        const { result } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: `Shirt ${asset.id} ${thumbnail}`,
                thumbnail,
                images: [
                  { url: asset.url },
                  { url: "https://other.test/image.png" },
                ],
                options: [{ title: "Size", values: ["S", "M"] }],
                variants: [
                  { title: "S", options: { Size: "S" }, thumbnail },
                  {
                    title: "M",
                    options: { Size: "M" },
                    thumbnail: OTHER_THUMBNAIL,
                  },
                ],
              },
            ],
          },
        })
        return result[0].id
      }

      const getUrls = async (productId: string) => {
        const { data } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "product",
            fields: [
              "thumbnail",
              "images.url",
              "images.asset.id",
              "images.asset.url",
              "variants.title",
              "variants.thumbnail",
            ],
            filters: { id: productId },
          })
        const product = data[0] as any

        return {
          thumbnail: product.thumbnail,
          images: product.images
            .map((image) => ({
              url: image.url,
              asset: image.asset && {
                id: image.asset.id,
                url: image.asset.url,
              },
            }))
            // The image that uses an asset first.
            .sort((a, b) => Number(!!b.asset) - Number(!!a.asset)),
          variants: Object.fromEntries(
            product.variants.map((v) => [v.title, v.thumbnail])
          ),
        }
      }

      const expectedUrls = (asset: AssetDTO, url: string) => ({
        thumbnail: url,
        images: [
          { url, asset: { id: asset.id, url } },
          { url: "https://other.test/image.png", asset: undefined },
        ],
        variants: { S: url, M: OTHER_THUMBNAIL },
      })

      describe("rewriteAssetUrlsWorkflow", () => {
        const newUrl = "https://cdn.test/shirt.png"

        it("updates the asset, its product images, and the thumbnails that use the previous URL", async () => {
          const asset = await createAsset()
          const productId = await createProduct(asset)
          const otherProductId = await createProduct(asset, OTHER_THUMBNAIL)

          const { result } = await rewriteAssetUrlsWorkflow(container).run({
            input: { assets: [{ id: asset.id, url: newUrl }] },
          })

          const updated = await service.retrieveAsset(asset.id)
          expect(updated).toEqual({
            ...asset,
            url: newUrl,
            updated_at: expect.anything(),
          })
          expect(result).toEqual(JSON.parse(JSON.stringify([updated])))

          expect(await getUrls(productId)).toEqual(expectedUrls(asset, newUrl))
          expect(await getUrls(otherProductId)).toEqual({
            ...expectedUrls(asset, newUrl),
            thumbnail: OTHER_THUMBNAIL,
            variants: { S: OTHER_THUMBNAIL, M: OTHER_THUMBNAIL },
          })
          expect(
            await service.listAssetReferenceCounts({ asset_id: asset.id })
          ).toEqual([
            { asset_id: asset.id, reference: "product_image", count: 2 },
          ])
        })

        it("updates several assets, each with its own URL", async () => {
          const shirt = await createAsset()
          const hat = await createAsset({ filename: "hat.png" })
          const shirtProductId = await createProduct(shirt)
          const hatProductId = await createProduct(hat)

          // Swapped, so an update that isn't based on the initial state would fail.
          await rewriteAssetUrlsWorkflow(container).run({
            input: {
              assets: [
                { id: shirt.id, url: hat.url },
                { id: hat.id, url: shirt.url },
              ],
            },
          })

          expect(await getUrls(shirtProductId)).toEqual(
            expectedUrls(shirt, hat.url)
          )
          expect(await getUrls(hatProductId)).toEqual(
            expectedUrls(hat, shirt.url)
          )
        })

        it("skips assets whose URL is unchanged", async () => {
          const unchanged = await createAsset()
          const changed = await createAsset({ filename: "hat.png" })
          const relocateSpy = jest.spyOn(service, "relocateAssets")
          const imagesSpy = jest.spyOn(productService, "updateProductImages")

          const { result } = await rewriteAssetUrlsWorkflow(container).run({
            input: {
              assets: [
                { id: unchanged.id, url: unchanged.url },
                { id: changed.id, url: newUrl },
              ],
            },
          })

          expect(result.map((asset) => asset.id)).toEqual([changed.id])
          expect(await service.retrieveAsset(unchanged.id)).toEqual(unchanged)

          relocateSpy.mockClear()
          const { result: secondResult } = await rewriteAssetUrlsWorkflow(
            container
          ).run({ input: { assets: [{ id: changed.id, url: newUrl }] } })

          expect(secondResult).toEqual([])
          expect(relocateSpy).not.toHaveBeenCalled()
          expect(imagesSpy).not.toHaveBeenCalled()
        })

        it("fails without changing anything if an asset doesn't exist", async () => {
          const asset = await createAsset()

          const { errors } = await rewriteAssetUrlsWorkflow(container).run({
            input: {
              assets: [
                { id: asset.id, url: newUrl },
                { id: "asset_missing", url: newUrl },
              ],
            },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.type).toEqual(MedusaError.Types.NOT_FOUND)
          expect(errors[0].error.message).toContain("asset_missing")
          expect(await service.retrieveAsset(asset.id)).toEqual(asset)
        })

        it("restores all URLs when a later step fails", async () => {
          const asset = await createAsset()
          const productId = await createProduct(asset)
          const imagesSpy = jest.spyOn(productService, "updateProductImages")

          const { errors } = await rewriteThenFailWorkflow(container).run({
            input: { assets: [{ id: asset.id, url: newUrl }] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Failed on purpose")
          // The update and its compensation.
          expect(imagesSpy).toHaveBeenCalledTimes(2)
          expect((await service.retrieveAsset(asset.id)).url).toEqual(asset.url)
          expect(await getUrls(productId)).toEqual(
            expectedUrls(asset, asset.url)
          )
        })

        it("restores all URLs when updating the thumbnails fails", async () => {
          const asset = await createAsset()
          const productId = await createProduct(asset)
          jest
            .spyOn(productService, "upsertProductVariants")
            .mockRejectedValueOnce(new Error("Variants failed"))

          const { errors } = await rewriteAssetUrlsWorkflow(container).run({
            input: { assets: [{ id: asset.id, url: newUrl }] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Variants failed")
          expect((await service.retrieveAsset(asset.id)).url).toEqual(asset.url)
          expect(await getUrls(productId)).toEqual(
            expectedUrls(asset, asset.url)
          )
        })
      })

      describe("transferAssetsWorkflow", () => {
        // Not valid UTF-8, so it's only preserved if it's handled as binary.
        const content = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff])

        it("moves the file to the active provider and updates the copies of its URL", async () => {
          const asset = await createAssetInOldProvider("old.png", content)
          const productId = await createProduct(asset)

          const { result } = await transferAssetsWorkflow(container).run({
            input: { ids: [asset.id] },
          })

          const transferred = await service.retrieveAsset(asset.id)
          expect(result).toEqual(JSON.parse(JSON.stringify([transferred])))
          // The copy isn't recorded as another asset.
          expect(await service.listAssets()).toHaveLength(1)
          expect(transferred).toEqual({
            ...asset,
            provider_id: service.getActiveProviderId(),
            file_id: expect.stringContaining("shirt.png"),
            url: expect.stringContaining("shirt.png"),
            updated_at: expect.anything(),
          })
          expect(await service.getAsBuffer(transferred.file_id)).toEqual(
            content
          )
          expect((await service.retrieveFile(transferred.file_id)).url).toEqual(
            transferred.url
          )

          expect(await getUrls(productId)).toEqual(
            expectedUrls(asset, transferred.url)
          )
        })

        it("skips assets that the active provider stores, even if they're private", async () => {
          const active = await createAsset({ access: "private" })
          const old = await createAssetInOldProvider("old.png", content)
          const createSpy = jest.spyOn(service, "createFiles")

          const { result } = await transferAssetsWorkflow(container).run({
            input: { ids: [active.id, old.id, old.id] },
          })

          expect(result.map((asset) => asset.id)).toEqual([old.id])
          expect(createSpy).toHaveBeenCalledTimes(1)
          expect(await service.retrieveAsset(active.id)).toEqual(active)
        })

        it("rejects private assets and assets that don't exist", async () => {
          const publicAsset = await createAssetInOldProvider("a.png", content)
          const privateAsset = await createAssetInOldProvider(
            "b.png",
            content,
            { access: "private" }
          )
          const createSpy = jest.spyOn(service, "createFiles")

          const { errors } = await transferAssetsWorkflow(container).run({
            input: { ids: [publicAsset.id, privateAsset.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.type).toEqual(MedusaError.Types.INVALID_DATA)
          expect(errors[0].error.message).toContain(privateAsset.id)
          expect(errors[0].error.message).not.toContain(publicAsset.id)

          const { errors: missingErrors } = await transferAssetsWorkflow(
            container
          ).run({
            input: { ids: [publicAsset.id, "asset_missing"] },
            throwOnError: false,
          })

          expect(missingErrors[0].error.type).toEqual(
            MedusaError.Types.NOT_FOUND
          )
          expect(missingErrors[0].error.message).toContain("asset_missing")

          expect(createSpy).not.toHaveBeenCalled()
          expect(await service.retrieveAsset(publicAsset.id)).toEqual(
            publicAsset
          )
        })

        it("leaves no new files and keeps the assets if a download fails", async () => {
          const first = await createAssetInOldProvider("first.png", content)
          const missing = await createAssetInOldProvider("missing.png", null)
          const createSpy = jest.spyOn(service, "createFiles")

          // The failing asset is transferred last, after a file is uploaded.
          const list = service.listAssets.bind(service)
          jest
            .spyOn(service, "listAssets")
            .mockImplementationOnce(async (...args) =>
              (await list(...args)).sort((a) => (a.id === first.id ? -1 : 1))
            )

          const { errors } = await transferAssetsWorkflow(container).run({
            input: { ids: [first.id, missing.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toEqual(
            `Failed to download the file of asset ${missing.id} from ${missing.url}: the server responded with status 404`
          )

          expect(createSpy).toHaveBeenCalledTimes(1)
          const uploaded = (await createSpy.mock.results[0].value) as any
          await expect(service.getAsBuffer(uploaded.id)).rejects.toThrow()
          expect(await service.retrieveAsset(first.id)).toEqual(first)
          expect(await service.retrieveAsset(missing.id)).toEqual(missing)
        })

        it("names the asset if the download fails with a network error", async () => {
          const asset = await createAssetInOldProvider("old.png", content)
          // Nothing listens on port 1.
          await service.relocateAssets({
            id: asset.id,
            url: "http://127.0.0.1:1/old.png",
          })

          const { errors } = await transferAssetsWorkflow(container).run({
            input: { ids: [asset.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain(
            `Failed to download the file of asset ${asset.id}`
          )
        })

        it("keeps the file of another asset if the provider returns its key", async () => {
          const existing = await createAsset()
          const old = await createAssetInOldProvider("old.png", content)
          jest.spyOn(service, "createFiles").mockResolvedValueOnce({
            id: existing.file_id,
            url: existing.url,
          } as any)

          const { errors } = await transferAssetsWorkflow(container).run({
            input: { ids: [old.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("already exists")
          expect(
            (await service.getAsBuffer(existing.file_id)).toString()
          ).toEqual("shirt")
          expect(await service.retrieveAsset(old.id)).toEqual(old)
        })

        it("deletes the new file when a later step fails, even if its key is the original's", async () => {
          const old = await createAssetInOldProvider("same.png", content)
          jest.spyOn(service, "createFiles").mockResolvedValueOnce({
            id: old.file_id,
            url: "https://new.test/same.png",
          } as any)
          const deleteSpy = jest.spyOn(service.getProvider(), "delete")

          const { errors } = await transferThenFailWorkflow(container).run({
            input: { ids: [old.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Failed on purpose")
          expect(deleteSpy).toHaveBeenCalledWith([{ fileKey: old.file_id }])
          expect((await service.retrieveAsset(old.id)).url).toEqual(old.url)
        })

        it("restores everything and deletes the new file when a later step fails", async () => {
          const asset = await createAssetInOldProvider("old.png", content)
          const productId = await createProduct(asset)
          const createSpy = jest.spyOn(service, "createFiles")

          const { errors } = await transferThenFailWorkflow(container).run({
            input: { ids: [asset.id] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Failed on purpose")

          expect(createSpy).toHaveBeenCalledTimes(1)
          const uploaded = (await createSpy.mock.results[0].value) as any
          await expect(service.getAsBuffer(uploaded.id)).rejects.toThrow()

          expect(await service.retrieveAsset(asset.id)).toEqual({
            ...asset,
            updated_at: expect.anything(),
          })
          expect(await getUrls(productId)).toEqual(
            expectedUrls(asset, asset.url)
          )
        })
      })
    })
  },
})
