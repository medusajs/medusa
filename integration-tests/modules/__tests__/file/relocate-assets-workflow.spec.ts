import {
  createProductsWorkflow,
  relocateAssetsWorkflow,
  relocateAssetsWorkflowId,
  RelocateAssetsWorkflowInput,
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

jest.setTimeout(100000)

const OTHER_PROVIDER_ID = "s3_other"
type FileInput = UploadFilesWorkflowInput["files"][number]

const OTHER_THUMBNAIL = "https://other.test/thumbnail.png"

const failStep = createStep("fail-after-relocation", async () => {
  throw new Error("Failed on purpose")
})

const relocateThenFailWorkflow = createWorkflow(
  `${relocateAssetsWorkflowId}-then-fail`,
  (input: WorkflowData<RelocateAssetsWorkflowInput>) => {
    relocateAssetsWorkflow.runAsStep({ input })
    failStep()
  }
)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("relocateAssetsWorkflow", () => {
      let container: MedusaContainer
      let service: IFileModuleService
      let productService: IProductModuleService

      beforeEach(() => {
        container = getContainer()
        service = container.resolve(Modules.FILE)
        productService = container.resolve(Modules.PRODUCT)
      })

      afterEach(async () => {
        jest.restoreAllMocks()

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

      const newUrl = "https://cdn.test/shirt.png"

      it("updates the asset, its product images, and the thumbnails that use the previous URL", async () => {
        const asset = await createAsset()
        const productId = await createProduct(asset)
        const otherProductId = await createProduct(asset, OTHER_THUMBNAIL)

        const { result } = await relocateAssetsWorkflow(container).run({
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
        await relocateAssetsWorkflow(container).run({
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

      it("changes the provider and key of the asset's file", async () => {
        const asset = await createAsset()
        const productId = await createProduct(asset)
        // Only the file, so that none is left on disk once the asset has another provider.
        await service.getProvider().delete({ fileKey: asset.file_id })

        await relocateAssetsWorkflow(container).run({
          input: {
            assets: [
              {
                id: asset.id,
                url: newUrl,
                file_id: "moved.png",
                provider_id: OTHER_PROVIDER_ID,
              },
            ],
          },
        })

        expect(await service.retrieveAsset(asset.id)).toEqual({
          ...asset,
          url: newUrl,
          file_id: "moved.png",
          provider_id: OTHER_PROVIDER_ID,
          updated_at: expect.anything(),
        })
        expect(await getUrls(productId)).toEqual(expectedUrls(asset, newUrl))
      })

      it("fails without changing anything if an asset doesn't exist", async () => {
        const asset = await createAsset()

        const { errors } = await relocateAssetsWorkflow(container).run({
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

      it("restores the assets and all URLs when a later step fails", async () => {
        const asset = await createAsset()
        const productId = await createProduct(asset)
        // Already set to the new URL, so rolling back must not change its thumbnails.
        const otherProductId = await createProduct(asset, newUrl)
        const imagesSpy = jest.spyOn(productService, "updateProductImages")

        const { errors } = await relocateThenFailWorkflow(container).run({
          input: {
            assets: [
              {
                id: asset.id,
                url: newUrl,
                file_id: "moved.png",
                provider_id: OTHER_PROVIDER_ID,
              },
            ],
          },
          throwOnError: false,
        })

        expect(errors).toHaveLength(1)
        expect(errors[0].error.message).toContain("Failed on purpose")
        // The update and its compensation.
        expect(imagesSpy).toHaveBeenCalledTimes(2)
        expect(await service.retrieveAsset(asset.id)).toEqual({
          ...asset,
          updated_at: expect.anything(),
        })
        expect(await getUrls(productId)).toEqual(expectedUrls(asset, asset.url))
        expect(await getUrls(otherProductId)).toEqual({
          ...expectedUrls(asset, asset.url),
          thumbnail: newUrl,
          variants: { S: newUrl, M: OTHER_THUMBNAIL },
        })
      })

      it("restores all URLs when updating the thumbnails fails", async () => {
        const asset = await createAsset()
        const productId = await createProduct(asset)
        jest
          .spyOn(productService, "upsertProductVariants")
          .mockRejectedValueOnce(new Error("Variants failed"))

        const { errors } = await relocateAssetsWorkflow(container).run({
          input: { assets: [{ id: asset.id, url: newUrl }] },
          throwOnError: false,
        })

        expect(errors).toHaveLength(1)
        expect(errors[0].error.message).toContain("Variants failed")
        expect((await service.retrieveAsset(asset.id)).url).toEqual(asset.url)
        expect(await getUrls(productId)).toEqual(expectedUrls(asset, asset.url))
      })
    })
  },
})
