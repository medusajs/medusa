import {
  createAssetReferencesStep,
  deleteAssetReferencesStep,
  DeleteAssetReferencesStepInput,
  deleteAssetReferencesWorkflow,
  deleteAssetReferencesWorkflowId,
  deleteFilesWorkflow,
  updateAssetsWorkflow,
  updateAssetsWorkflowId,
  uploadFilesWorkflow,
  uploadFilesWorkflowId,
  UploadFilesWorkflowInput,
} from "@medusajs/core-flows"
import {
  createStep,
  createWorkflow,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import FileModule from "@medusajs/medusa/file"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  AssetDTO,
  CreateAssetReferenceDTO,
  FileDTO,
  IFileModuleService,
  MedusaContainer,
  UpdateAssetDTO,
} from "@medusajs/types"
import {
  AssetReferenceWorkflowEvents,
  AssetWorkflowEvents,
  ContainerRegistrationKeys,
  defineLink,
  MedusaError,
  Modules,
} from "@medusajs/utils"
import { setTimeout } from "timers/promises"
import BrandModule from "../../src/modules/brand"

jest.setTimeout(100000)

const failStep = createStep("fail-after-assets", async () => {
  throw new Error("Failed on purpose")
})

const uploadFilesThenFailWorkflow = createWorkflow(
  `${uploadFilesWorkflowId}-then-fail`,
  (input: WorkflowData<UploadFilesWorkflowInput>) => {
    uploadFilesWorkflow.runAsStep({ input })
    failStep()
  }
)

const updateAssetsThenFailWorkflow = createWorkflow(
  `${updateAssetsWorkflowId}-then-fail`,
  (input: WorkflowData<{ assets: UpdateAssetDTO[] }>) => {
    updateAssetsWorkflow.runAsStep({ input })
    failStep()
  }
)

const createReferencesWorkflow = createWorkflow(
  "create-asset-references-test",
  (
    input: WorkflowData<{
      references: CreateAssetReferenceDTO[]
      fail: boolean
    }>
  ) => {
    const references = createAssetReferencesStep(input.references)
    when(input, ({ fail }) => fail).then(() => failStep())
    return new WorkflowResponse(references)
  }
)

const deleteReferencesWorkflow = createWorkflow(
  "delete-asset-references-test",
  (
    input: WorkflowData<{
      delete: DeleteAssetReferencesStepInput
      fail: boolean
    }>
  ) => {
    deleteAssetReferencesStep(input.delete)
    when(input, ({ fail }) => fail).then(() => failStep())
  }
)

const deleteReferencesThenFailWorkflow = createWorkflow(
  `${deleteAssetReferencesWorkflowId}-then-fail`,
  (input: WorkflowData<{ ids: string[] }>) => {
    deleteAssetReferencesWorkflow.runAsStep({ input })
    failStep()
  }
)

type FileInput = UploadFilesWorkflowInput["files"][number]

const buildFile = (data: Partial<FileInput> = {}): FileInput => ({
  filename: "shirt.png",
  mimeType: "image/png",
  access: "public",
  content: Buffer.from("shirt").toString("base64"),
  ...data,
})

medusaIntegrationTestRunner({
  hooks: {
    beforeServerStart: async () => {
      defineLink(
        {
          linkable: BrandModule.linkable.brand,
          field: "id",
        },
        {
          ...FileModule.linkable.assetReference.id,
          primaryKey: "reference_id",
        },
        {
          readOnly: true,
          // Setting `isList` on the link itself fails, as the shortcut would be registered twice.
          shortcut: {
            property: "assets",
            path: "asset_reference.asset",
            isList: true,
          },
        }
      )
    },
  },
  testSuite: ({ getContainer }) => {
    describe("Asset workflows", () => {
      let container: MedusaContainer
      let service: IFileModuleService

      beforeEach(() => {
        container = getContainer()
        service = container.resolve(Modules.FILE)
      })

      afterEach(async () => {
        jest.restoreAllMocks()

        // Removes the files that the local provider wrote to disk.
        const assets = await service.listAssets()
        await service.deleteAssetReferences({
          asset_id: assets.map((asset) => asset.id),
        })
        await service.deleteFiles(assets.map((asset) => asset.file_id))
      })

      const createAssets = async (
        ...files: FileInput[]
      ): Promise<AssetDTO[]> => {
        const { result } = await uploadFilesWorkflow(container).run({
          input: { files },
        })
        return result.map((file) => file.asset!)
      }

      // Events are grouped until the workflow finishes, so the released ones are what subscribers receive.
      const collectEvents = (eventName: string) => {
        const eventBus = container.resolve(Modules.EVENT_BUS)
        const received: unknown[] = []
        const subscriber = async ({ data }) => {
          received.push(data)
        }
        const context = { subscriberId: `${eventName}-test` }
        eventBus.subscribe(eventName, subscriber, context)

        return {
          received,
          stop: () => eventBus.unsubscribe(eventName, subscriber, context),
        }
      }

      describe("uploadFilesWorkflow", () => {
        it("uploads the files and records the tracked ones as assets", async () => {
          const { result } = await uploadFilesWorkflow(container).run({
            input: {
              files: [
                buildFile({ alt_text: "A shirt", metadata: { color: "red" } }),
                buildFile({ filename: "temporary.png", track: false }),
              ],
            },
          })
          const [file, temporary] = result

          expect(await service.retrieveAsset(file.asset!.id)).toEqual(
            expect.objectContaining({
              file_id: file.id,
              provider_id: service.getActiveProviderId(),
              filename: "shirt.png",
              mime_type: "image/png",
              alt_text: "A shirt",
              metadata: { color: "red" },
            })
          )
          expect((await service.getAsBuffer(file.id)).toString()).toBe("shirt")
          expect(temporary.asset).toBeNull()
          expect(await service.listAssets()).toHaveLength(1)

          await service.deleteFiles(temporary.id)
        })

        it("deletes the files and their assets when a later step fails", async () => {
          const createSpy = jest.spyOn(service, "createFiles")

          const { errors } = await uploadFilesThenFailWorkflow(container).run({
            input: { files: [buildFile()] },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Failed on purpose")

          const [created] = (await createSpy.mock.results[0]
            .value) as unknown as FileDTO[]

          expect(await service.listAssets({ file_id: created.id })).toEqual([])
          await expect(service.getAsBuffer(created.id)).rejects.toThrow()
        })
      })

      describe("updateAssetsWorkflow", () => {
        it("updates the assets and emits an event for each", async () => {
          const [asset, otherAsset] = await createAssets(
            buildFile(),
            buildFile({ filename: "hat.png" })
          )
          const { received, stop } = collectEvents(AssetWorkflowEvents.UPDATED)

          const { result } = await updateAssetsWorkflow(container).run({
            input: {
              assets: [
                {
                  id: asset.id,
                  filename: "red-shirt.png",
                  alt_text: "A red shirt",
                  metadata: { color: "red" },
                },
                { id: otherAsset.id, alt_text: "A hat" },
              ],
            },
          })
          await setTimeout(100)
          stop()

          const expected = expect.objectContaining({
            id: asset.id,
            filename: "red-shirt.png",
            alt_text: "A red shirt",
            metadata: { color: "red" },
          })
          expect(result).toHaveLength(2)
          expect(result).toEqual(
            expect.arrayContaining([
              expected,
              expect.objectContaining({ id: otherAsset.id, alt_text: "A hat" }),
            ])
          )
          expect(await service.retrieveAsset(asset.id)).toEqual(expected)
          expect(received).toHaveLength(2)
          expect(received).toEqual(
            expect.arrayContaining([{ id: asset.id }, { id: otherAsset.id }])
          )
        })

        it("restores the previous values and emits nothing when a later step fails", async () => {
          const [withValues, withoutValues] = await createAssets(
            buildFile({ alt_text: "A shirt", metadata: { color: "blue" } }),
            buildFile({ filename: "hat.png" })
          )

          const update = {
            filename: "updated.png",
            alt_text: "Updated",
            metadata: { color: "red", size: "S" },
          }
          const updateSpy = jest.spyOn(service, "updateAssets")
          const { received, stop } = collectEvents(AssetWorkflowEvents.UPDATED)

          const { errors } = await updateAssetsThenFailWorkflow(container).run({
            input: {
              assets: [
                { id: withValues.id, ...update },
                { id: withoutValues.id, ...update },
              ],
            },
            throwOnError: false,
          })
          await setTimeout(100)
          stop()

          expect(errors).toHaveLength(1)
          expect(errors[0].error.message).toContain("Failed on purpose")
          // The update and its compensation.
          expect(updateSpy).toHaveBeenCalledTimes(2)
          expect(received).toEqual([])

          expect(await service.retrieveAsset(withValues.id)).toEqual(
            expect.objectContaining({
              filename: "shirt.png",
              alt_text: "A shirt",
              metadata: { color: "blue" },
            })
          )
          expect(await service.retrieveAsset(withoutValues.id)).toEqual(
            expect.objectContaining({
              filename: "hat.png",
              alt_text: null,
              metadata: null,
            })
          )
        })
      })

      describe("deleteFilesWorkflow", () => {
        it("deletes an unused file and its asset", async () => {
          const [asset] = await createAssets(buildFile())

          await deleteFilesWorkflow(container).run({
            input: { ids: [asset.file_id] },
          })

          expect(await service.listAssets({ id: asset.id })).toEqual([])
          await expect(service.getAsBuffer(asset.file_id)).rejects.toThrow()
        })

        it("rejects deleting the files of referenced assets until their references are deleted", async () => {
          const [used, unused] = await createAssets(
            buildFile(),
            buildFile({ filename: "hat.png" })
          )
          const ids = [used.file_id, unused.file_id]
          await service.createAssetReferences([
            { asset_id: used.id, reference: "brand", reference_id: "brand_1" },
            {
              asset_id: used.id,
              reference: "product_image",
              reference_id: "img_1",
            },
            {
              asset_id: used.id,
              reference: "product_image",
              reference_id: "img_2",
            },
          ])

          const { errors } = await deleteFilesWorkflow(container).run({
            input: { ids },
            throwOnError: false,
          })

          expect(errors).toHaveLength(1)
          expect(errors[0].error).toEqual(
            expect.objectContaining({
              type: MedusaError.Types.NOT_ALLOWED,
              message: `The file "shirt.png" can't be deleted because it's used by 2 product images and 1 brand. Remove it from them first.`,
            })
          )
          expect(await service.listAssets({ file_id: ids })).toHaveLength(2)
          expect((await service.getAsBuffer(used.file_id)).toString()).toBe(
            "shirt"
          )

          await service.deleteAssetReferences({ asset_id: used.id })
          await deleteFilesWorkflow(container).run({ input: { ids } })

          expect(await service.listAssets({ file_id: ids })).toEqual([])
        })
      })

      describe("asset reference steps", () => {
        const brandReference = (asset: AssetDTO, reference_id: string) => ({
          asset_id: asset.id,
          reference: "brand",
          reference_id,
        })

        const listReferences = async () =>
          (
            await service.listAssetReferences(
              {},
              { order: { reference_id: "ASC", asset_id: "ASC" } }
            )
          ).map(({ id, asset_id, reference, reference_id }) => ({
            id,
            asset_id,
            reference,
            reference_id,
          }))

        it("creates references, and deletes them when a later step fails", async () => {
          const [asset] = await createAssets(buildFile())
          const data = [
            brandReference(asset, "brand_1"),
            brandReference(asset, "brand_2"),
          ]

          const { errors } = await createReferencesWorkflow(container).run({
            input: { references: data, fail: true },
            throwOnError: false,
          })

          expect(errors[0].error.message).toContain("Failed on purpose")
          expect(await listReferences()).toEqual([])

          const { result } = await createReferencesWorkflow(container).run({
            input: { references: data, fail: false },
          })

          expect(result.map((r) => r.reference_id)).toEqual([
            "brand_1",
            "brand_2",
          ])
          expect(await listReferences()).toHaveLength(2)
        })

        it("deletes references, and restores them when a later step fails", async () => {
          const [shirt, hat] = await createAssets(
            buildFile(),
            buildFile({ filename: "hat.png" })
          )
          await service.createAssetReferences([
            brandReference(shirt, "brand_1"),
            brandReference(hat, "brand_1"),
            brandReference(shirt, "brand_2"),
          ])
          const before = await listReferences()

          const deleteReferences = async (
            input: DeleteAssetReferencesStepInput,
            fail = false
          ) =>
            await deleteReferencesWorkflow(container).run({
              input: { delete: input, fail },
              throwOnError: false,
            })

          const { errors } = await deleteReferences(
            { reference: "brand", reference_id: ["brand_1", "brand_2"] },
            true
          )
          expect(errors[0].error.message).toContain("Failed on purpose")
          expect(await listReferences()).toEqual(before)

          await deleteReferences({
            reference: "product",
            reference_id: "brand_1",
          })
          expect(await listReferences()).toEqual(before)

          await deleteReferences({
            reference: "brand",
            reference_id: "brand_1",
            asset_id: hat.id,
          })
          expect(await listReferences()).toEqual(
            before.filter((r) => r.asset_id !== hat.id)
          )

          await deleteReferences({
            reference: "brand",
            reference_id: "brand_1",
          })
          const remaining = await listReferences()
          expect(remaining).toEqual([
            expect.objectContaining(brandReference(shirt, "brand_2")),
          ])

          await deleteReferences({ ids: [remaining[0].id] })
          expect(await listReferences()).toEqual([])
        })
      })

      describe("deleteAssetReferencesWorkflow", () => {
        const getReferences = async () =>
          (
            await service.listAssetReferences(
              {},
              { order: { reference_id: "ASC" } }
            )
          ).map(({ id, asset_id, reference, reference_id }) => ({
            id,
            asset_id,
            reference,
            reference_id,
          }))

        const createReferences = async () => {
          const [asset] = await createAssets(buildFile())
          await service.createAssetReferences(
            ["brand_1", "brand_2", "brand_3"].map((reference_id) => ({
              asset_id: asset.id,
              reference: "brand",
              reference_id,
            }))
          )
          return await getReferences()
        }

        it("deletes the references and emits an event for each", async () => {
          const [first, second, third] = await createReferences()
          const { received, stop } = collectEvents(
            AssetReferenceWorkflowEvents.DELETED
          )

          await deleteAssetReferencesWorkflow(container).run({
            input: { ids: [first.id, second.id] },
          })
          await setTimeout(100)
          stop()

          expect(await getReferences()).toEqual([third])
          expect(received).toHaveLength(2)
          expect(received).toEqual(expect.arrayContaining([first, second]))
        })

        it("emits nothing when no reference was deleted", async () => {
          const before = await createReferences()
          const { received, stop } = collectEvents(
            AssetReferenceWorkflowEvents.DELETED
          )

          await deleteAssetReferencesWorkflow(container).run({
            input: { ids: ["assetref_missing"] },
          })
          await setTimeout(100)
          stop()

          expect(await getReferences()).toEqual(before)
          expect(received).toEqual([])
        })

        it("restores the references and emits nothing when a later step fails", async () => {
          const before = await createReferences()
          const { received, stop } = collectEvents(
            AssetReferenceWorkflowEvents.DELETED
          )

          const { errors } = await deleteReferencesThenFailWorkflow(
            container
          ).run({
            input: { ids: before.map(({ id }) => id) },
            throwOnError: false,
          })
          await setTimeout(100)
          stop()

          expect(errors[0].error.message).toContain("Failed on purpose")
          expect(await getReferences()).toEqual(before)
          expect(received).toEqual([])
        })
      })

      describe("read-only link of a custom data model", () => {
        it("retrieves the assets that a record references", async () => {
          const brandService = container.resolve("brand") as any
          const [withAssets, withAsset, withoutAssets] =
            await brandService.createBrands([
              { name: "Acme" },
              { name: "Single" },
              { name: "Other" },
            ])
          const [shirt, hat] = await createAssets(
            buildFile(),
            buildFile({ filename: "hat.png" })
          )
          await service.createAssetReferences(
            [
              [shirt, withAssets],
              [hat, withAssets],
              [hat, withAsset],
            ].map(([asset, brand]) => ({
              asset_id: asset.id,
              reference: "brand",
              reference_id: brand.id,
            }))
          )

          const { data } = await container
            .resolve(ContainerRegistrationKeys.QUERY)
            .graph({
              entity: "brand",
              fields: ["id", "assets.id", "assets.url"],
              filters: { id: [withAssets.id, withAsset.id, withoutAssets.id] },
            })
          const assetsByBrand = Object.fromEntries(
            data.map((brand: any) => [brand.id, brand.assets])
          )

          expect(assetsByBrand[withAssets.id]).toHaveLength(2)
          expect(assetsByBrand[withAssets.id]).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ id: shirt.id, url: shirt.url }),
              expect.objectContaining({ id: hat.id, url: hat.url }),
            ])
          )
          expect(assetsByBrand[withAsset.id]).toEqual([
            expect.objectContaining({ id: hat.id }),
          ])
          expect(assetsByBrand[withoutAssets.id]).toEqual([])
        })
      })
    })
  },
})
