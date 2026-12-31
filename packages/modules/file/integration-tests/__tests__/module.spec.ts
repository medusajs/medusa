import {
  AssetDTO,
  CreateAssetReferenceDTO,
  CreateFileDTO,
  FilterableAssetReferenceProps,
  IFileModuleService,
  RelocateAssetDTO,
} from "@medusajs/framework/types"
import { MedusaError, Module, Modules } from "@medusajs/framework/utils"
import {
  MockEventBusService,
  moduleIntegrationTestRunner,
} from "@medusajs/test-utils"
import { FileModuleService } from "@services"
import { resolve } from "path"
import { setTimeout as sleep } from "timers/promises"

jest.setTimeout(100000)

const PROVIDER_ID = "fixtures-file-provider_default-provider"
const OTHER_PROVIDER_ID = "s3_s3"

const moduleOptions = {
  providers: [
    {
      resolve: resolve(
        process.cwd() +
          "/integration-tests/__fixtures__/providers/default-provider"
      ),
      id: "default-provider",
    },
  ],
}

const toBase64 = (content: string) => Buffer.from(content).toString("base64")

const buildFile = (data: Partial<CreateFileDTO> = {}): CreateFileDTO => ({
  filename: "shirt.png",
  mimeType: "image/png",
  content: toBase64("héllo"),
  ...data,
})

moduleIntegrationTestRunner<IFileModuleService>({
  moduleName: Modules.FILE,
  moduleOptions,
  testSuite: ({ service, MikroOrmWrapper }) => {
    const storedContent = (key: string) =>
      service.getProvider().getPresignedDownloadUrl({ fileKey: key })

    const moveToOtherProvider = (id: string) =>
      MikroOrmWrapper.forkManager().execute(
        `update "asset" set "provider_id" = ? where "id" = ?`,
        [OTHER_PROVIDER_ID, id]
      )

    const createAsset = async (
      data?: Partial<CreateFileDTO>
    ): Promise<AssetDTO> => (await service.createFiles(buildFile(data))).asset!

    describe("File Module Service", () => {
      afterEach(() => {
        jest.restoreAllMocks()
      })

      it(`should export the appropriate linkable configuration`, () => {
        const linkable = Module(Modules.FILE, {
          service: FileModuleService,
        }).linkable

        expect(Object.keys(linkable)).toEqual([
          "asset",
          "assetReference",
          "file",
        ])

        Object.keys(linkable).forEach((key) => {
          delete linkable[key].toJSON
        })

        expect(linkable).toEqual({
          asset: {
            id: {
              entity: "Asset",
              field: "asset",
              linkable: "asset_id",
              primaryKey: "id",
              serviceName: "file",
            },
          },
          assetReference: {
            id: {
              entity: "AssetReference",
              field: "assetReference",
              linkable: "asset_reference_id",
              primaryKey: "id",
              serviceName: "file",
            },
          },
          file: {
            id: {
              entity: "File",
              field: "file",
              linkable: "file_id",
              primaryKey: "id",
              serviceName: "file",
            },
          },
        })
      })

      it("creates and gets a file", async () => {
        const res = await service.createFiles({
          filename: "test.jpg",
          mimeType: "image/jpeg",
          content: Buffer.from("test"),
        })

        expect(res).toEqual({
          id: "test.jpg",
          url: "test.jpg",
          asset: expect.objectContaining({ file_id: "test.jpg", size: 4 }),
        })

        // The fake provider returns the file content as the url
        const downloadUrl = await service.retrieveFile("test.jpg")
        expect(await new Response(downloadUrl.url).text()).toEqual("test")
      })

      it("generates a presigned upload URL", async () => {
        const res = await service.getUploadFileUrls({
          filename: "test.jpg",
          mimeType: "image/jpeg",
        })

        expect(res).toEqual({
          url: "presigned-url/test.jpg",
          key: "test.jpg",
        })
      })

      it("fails to get a presigned upload URL if a filename isn't provided", async () => {
        const err = await service
          .getUploadFileUrls({
            filename: "",
            mimeType: "image/jpeg",
          })
          .catch((err) => err)

        expect(err.message).toEqual(
          "File name is required to get a presigned upload URL"
        )
      })

      it("returns the registered ID of the active provider", () => {
        expect(service.getActiveProviderId()).toEqual(PROVIDER_ID)
      })

      describe("createFiles", () => {
        it("uploads the file and records it as an asset", async () => {
          const upload = jest.spyOn(service.getProvider(), "upload")

          const file = await service.createFiles(
            buildFile({
              access: "public",
              alt_text: "A red shirt",
              metadata: { color: "red" },
            })
          )

          expect(file).toEqual({
            id: "shirt.png",
            url: "shirt.png",
            asset: expect.objectContaining({
              id: expect.stringMatching(/^asset_/),
              file_id: "shirt.png",
              provider_id: PROVIDER_ID,
              url: "shirt.png",
              filename: "shirt.png",
              mime_type: "image/png",
              // "é" takes two bytes
              size: 6,
              access: "public",
              alt_text: "A red shirt",
              metadata: { color: "red" },
            }),
          })
          expect(await service.retrieveAsset(file.asset!.id)).toEqual(
            file.asset
          )
          expect(await storedContent("shirt.png")).toEqual(toBase64("héllo"))
          // The provider doesn't receive the attributes that are only recorded.
          expect(upload).toHaveBeenCalledWith({
            filename: "shirt.png",
            mimeType: "image/png",
            content: toBase64("héllo"),
            access: "public",
          })
        })

        it("records the access that providers default to", async () => {
          expect((await createAsset()).access).toEqual("private")
        })

        it.each([
          ["text/csv", "héllo,", 7],
          ["image/png", Buffer.from([0x89, 0x50, 0xff]).toString("binary"), 3],
        ])(
          "records the size of raw %s content",
          async (mimeType, content, size) => {
            expect((await createAsset({ mimeType, content })).size).toEqual(
              size
            )
          }
        )

        it("returns the files in the order they're passed, and records only the tracked ones", async () => {
          const files = await service.createFiles([
            buildFile({ filename: "b.png" }),
            buildFile({ filename: "chunk.json", track: false }),
            buildFile({ filename: "a.png" }),
          ])

          expect(files.map((f) => [f.id, f.asset?.filename ?? null])).toEqual([
            ["b.png", "b.png"],
            ["chunk.json", null],
            ["a.png", "a.png"],
          ])
          expect(files[1].asset).toBeNull()
          expect(await service.listAssets()).toHaveLength(2)
          expect(await storedContent("chunk.json")).not.toEqual("")
        })

        it("deletes the uploaded files if recording them fails", async () => {
          const err = await service
            .createFiles([
              buildFile({ filename: "a.png" }),
              buildFile({ filename: "b.png", mimeType: null as any }),
              buildFile({ filename: "c.png", track: false }),
            ])
            .catch((e) => e)

          expect(err.message).toContain("mime_type")
          expect(await service.listAssets()).toHaveLength(0)
          for (const key of ["a.png", "b.png", "c.png"]) {
            expect(await storedContent(key)).toEqual("")
          }
        })

        it("deletes the uploaded files if another upload fails", async () => {
          const provider = service.getProvider()
          const upload = provider.upload.bind(provider)
          jest.spyOn(provider, "upload").mockImplementation(async (file) => {
            if (file.filename === "bad.png") {
              throw new Error("upload failed")
            }
            await new Promise((r) => setTimeout(r, 20))
            return await upload(file)
          })

          await expect(
            service.createFiles([
              buildFile({ filename: "bad.png" }),
              buildFile({ filename: "slow.png" }),
            ])
          ).rejects.toThrow("upload failed")

          expect(await service.listAssets()).toHaveLength(0)
          expect(await storedContent("slow.png")).toEqual("")
        })

        it("surfaces the original error if deleting the uploaded files fails", async () => {
          jest
            .spyOn(service.getProvider(), "delete")
            .mockRejectedValue(new Error("delete failed"))

          await expect(
            service.createFiles(buildFile({ mimeType: null as any }))
          ).rejects.toThrow("mime_type")
        })
      })

      describe("retrieveFile, listFiles, and listAndCountFiles", () => {
        it("return the download URL and the asset, or null for untracked files", async () => {
          const asset = await createAsset()
          await service.createFiles(
            buildFile({ filename: "chunk.json", track: false })
          )
          // The fake provider returns the file content as the url
          const url = toBase64("héllo")
          const tracked = { id: "shirt.png", url, asset }
          const untracked = { id: "chunk.json", url, asset: null }

          expect(await service.retrieveFile("shirt.png")).toEqual(tracked)
          expect(await service.retrieveFile("chunk.json")).toEqual(untracked)

          const filters = { id: ["chunk.json", "shirt.png"] as any }
          expect(await service.listFiles(filters)).toEqual([untracked, tracked])
          expect(await service.listAndCountFiles(filters)).toEqual([
            [untracked, tracked],
            2,
          ])
        })

        it("throw if the files aren't filtered by ID", async () => {
          await expect(service.listFiles()).rejects.toThrow("filtering by ID")
          await expect(service.listAndCountFiles({})).rejects.toThrow(
            "filtering by ID"
          )
        })

        it("don't request a file stored by another provider from the active one", async () => {
          const publicAsset = await createAsset({ access: "public" })
          const privateAsset = await createAsset({ filename: "private.png" })
          await moveToOtherProvider(publicAsset.id)
          await moveToOtherProvider(privateAsset.id)
          const getUrl = jest.spyOn(
            service.getProvider(),
            "getPresignedDownloadUrl"
          )

          expect(await service.retrieveFile("shirt.png")).toEqual({
            id: "shirt.png",
            url: publicAsset.url,
            asset: expect.objectContaining({
              id: publicAsset.id,
              provider_id: OTHER_PROVIDER_ID,
            }),
          })

          const err = await service.retrieveFile("private.png").catch((e) => e)
          expect(err.type).toEqual(MedusaError.Types.NOT_ALLOWED)
          expect(err.message).toContain(privateAsset.id)
          await expect(
            service.listFiles({ id: "private.png" })
          ).rejects.toThrow(privateAsset.id)
          expect(getUrl).not.toHaveBeenCalled()
        })
      })

      it.each([
        ["createAssets", "createFiles"],
        ["deleteAssets", "deleteFiles"],
        ["softDeleteAssets", "deleteFiles"],
      ])(
        "disables the generated %s method in favor of %s",
        async (method, fileMethod) => {
          const asset = await createAsset()

          const err = await service[method](asset.id).catch((e) => e)

          expect(err.type).toEqual(MedusaError.Types.NOT_ALLOWED)
          expect(err.message).toContain(fileMethod)
          expect(await service.listAssets()).toHaveLength(1)
        }
      )

      describe("listAssets", () => {
        it("filters assets without calling the provider", async () => {
          await service.createFiles([
            buildFile({ filename: "a.png", alt_text: "A red shirt" }),
            buildFile({ filename: "b.pdf", mimeType: "application/pdf" }),
          ])
          const getUrl = jest.spyOn(
            service.getProvider(),
            "getPresignedDownloadUrl"
          )

          const [byUrl, count] = await service.listAndCountAssets({
            url: "b.pdf",
          })
          const byTerm = await service.listAssets({ q: "red" })

          expect(count).toEqual(1)
          expect(byUrl[0].filename).toEqual("b.pdf")
          expect(byTerm.map((a) => a.filename)).toEqual(["a.png"])
          expect(getUrl).not.toHaveBeenCalled()
        })
      })

      describe("updateAssets", () => {
        it("updates the filename, alternative text, and metadata", async () => {
          const { id } = await createAsset({ alt_text: "A red shirt" })

          const updated = await service.updateAssets({
            id,
            filename: "renamed.png",
            alt_text: null,
            metadata: { color: "blue" },
          })

          expect(updated).toEqual(
            expect.objectContaining({
              id,
              filename: "renamed.png",
              alt_text: null,
              metadata: { color: "blue" },
              file_id: "shirt.png",
              url: "shirt.png",
            })
          )
        })

        it("ignores the attributes that describe the stored file", async () => {
          const asset = await createAsset()

          const [updated] = await service.updateAssets([
            {
              id: asset.id,
              alt_text: "A red shirt",
              file_id: "other",
              provider_id: OTHER_PROVIDER_ID,
              url: "other",
              mime_type: "text/plain",
              size: 1,
              access: "private",
            } as any,
          ])

          expect(updated).toEqual({
            ...asset,
            alt_text: "A red shirt",
            updated_at: expect.anything(),
          })
          expect(await service.retrieveAsset(asset.id)).toEqual(updated)
        })
      })

      describe("relocateAssets", () => {
        it("updates only the URL if the provider key isn't passed", async () => {
          const asset = await createAsset()

          const relocated = await service.relocateAssets({
            id: asset.id,
            url: "https://cdn.test/shirt.png",
            filename: "ignored.png",
          } as RelocateAssetDTO)

          expect(relocated).toEqual({
            ...asset,
            url: "https://cdn.test/shirt.png",
            updated_at: expect.anything(),
          })
          expect(await service.retrieveAsset(asset.id)).toEqual(relocated)
        })

        it("moves assets to and from a provider that isn't configured", async () => {
          const asset = await createAsset()
          const location = {
            id: asset.id,
            url: "https://s3.test/key",
            file_id: "key",
            provider_id: OTHER_PROVIDER_ID,
          }

          const [relocated] = await service.relocateAssets([location])
          expect(relocated).toEqual(expect.objectContaining(location))

          const restored = await service.relocateAssets({
            id: asset.id,
            url: asset.url,
            file_id: asset.file_id,
            provider_id: asset.provider_id,
          })
          expect(restored).toEqual({
            ...asset,
            updated_at: expect.anything(),
          })
          expect(await storedContent("shirt.png")).toEqual(toBase64("héllo"))
        })

        it.each([{ file_id: "key" }, { provider_id: OTHER_PROVIDER_ID }])(
          "fails if only %p is passed",
          async (partial) => {
            const asset = await createAsset()

            const err = await service
              .relocateAssets({ id: asset.id, url: "other", ...partial })
              .catch((e) => e)

            expect(err.type).toEqual(MedusaError.Types.INVALID_DATA)
            expect(err.message).toContain(asset.id)
            expect(await service.retrieveAsset(asset.id)).toEqual(asset)
          }
        )

        it("fails if another asset has the same provider and key", async () => {
          const a = await createAsset({ filename: "a.png" })
          const b = await createAsset({ filename: "b.png" })

          await expect(
            service.relocateAssets({
              id: b.id,
              url: a.url,
              file_id: a.file_id,
              provider_id: a.provider_id,
            })
          ).rejects.toThrow("already exists")
          expect((await service.retrieveAsset(b.id)).url).toEqual(b.url)
        })
      })

      describe("deleteFiles", () => {
        it("deletes the files, then permanently deletes their assets", async () => {
          const files = await service.createFiles(
            Array.from({ length: 20 }, (_, i) =>
              buildFile({ filename: `${i}.png` })
            )
          )
          const provider = service.getProvider()
          const deleteFile = provider.delete.bind(provider)
          let assetsDuringFileDeletion = 0
          const spy = jest
            .spyOn(provider, "delete")
            .mockImplementation(async (files) => {
              assetsDuringFileDeletion = (await service.listAssets()).length
              return await deleteFile(files)
            })

          await service.deleteFiles(files.map((file) => file.id))

          expect(spy).toHaveBeenCalledTimes(1)
          // The assets are deleted after the provider deleted the files.
          expect(assetsDuringFileDeletion).toEqual(20)
          expect(await storedContent("0.png")).toEqual("")
          expect(
            await service.listAssets({}, { withDeleted: true })
          ).toHaveLength(0)
        })

        it("deletes tracked and untracked files together", async () => {
          await service.createFiles([
            buildFile(),
            buildFile({ filename: "chunk.json", track: false }),
          ])

          await service.deleteFiles(["chunk.json", "shirt.png"])

          expect(await storedContent("chunk.json")).toEqual("")
          expect(await storedContent("shirt.png")).toEqual("")
          expect(await service.listAssets()).toHaveLength(0)
        })

        it("passes keys without an asset to the provider", async () => {
          const spy = jest.spyOn(service.getProvider(), "delete")

          await service.deleteFiles("missing.png")

          expect(spy).toHaveBeenCalledWith([{ fileKey: "missing.png" }])
        })

        it("keeps the asset if the provider fails to delete the file", async () => {
          const { id, file_id } = await createAsset()
          const spy = jest
            .spyOn(service.getProvider(), "delete")
            .mockRejectedValueOnce(new Error("delete failed"))

          await expect(service.deleteFiles(file_id)).rejects.toThrow(
            "delete failed"
          )
          expect((await service.retrieveAsset(id)).deleted_at).toBeNull()

          await service.deleteFiles(file_id)
          expect(spy).toHaveBeenCalledTimes(2)
          expect(await service.listAssets()).toHaveLength(0)
        })

        it("emits a single deleted event for an asset, and none if the provider fails", async () => {
          const { id, file_id } = await createAsset()
          const emit = jest.spyOn(MockEventBusService.prototype, "emit")
          jest
            .spyOn(service.getProvider(), "delete")
            .mockRejectedValueOnce(new Error("delete failed"))

          await service.deleteFiles(file_id).catch(() => {})
          expect(emit).not.toHaveBeenCalled()

          await service.deleteFiles(file_id)
          expect(emit).toHaveBeenCalledTimes(1)
          expect(emit.mock.calls[0][0]).toEqual([
            expect.objectContaining({
              name: "file.asset.deleted",
              data: { id },
            }),
          ])
        })

        it("deletes nothing if another provider stored one of the files", async () => {
          const own = await createAsset({ filename: "own.png" })
          const other = await createAsset({ filename: "other.png" })
          await moveToOtherProvider(other.id)
          const spy = jest.spyOn(service.getProvider(), "delete")

          const err = await service
            .deleteFiles(["untracked.png", own.file_id, other.file_id])
            .catch((e) => e)

          expect(err.type).toEqual(MedusaError.Types.NOT_ALLOWED)
          expect(err.message).toContain(other.id)
          expect(err.message).toContain(OTHER_PROVIDER_ID)
          expect(err.message).toContain(PROVIDER_ID)
          expect(err.message).not.toContain(own.id)
          expect(spy).not.toHaveBeenCalled()
          expect(await service.listAssets()).toHaveLength(2)
        })
      })

      describe("asset references", () => {
        const reference = (
          asset_id: string,
          reference: string,
          reference_id: string
        ) => ({ asset_id, reference, reference_id })

        const listTriples = async (
          filters?: FilterableAssetReferenceProps
        ): Promise<CreateAssetReferenceDTO[]> =>
          (
            await service.listAssetReferences(filters, {
              order: { asset_id: "ASC", reference: "ASC", reference_id: "ASC" },
            })
          ).map((r) => reference(r.asset_id, r.reference, r.reference_id))

        let shirt: AssetDTO
        let hat: AssetDTO

        beforeEach(async () => {
          shirt = await createAsset({ filename: "shirt.png" })
          hat = await createAsset({ filename: "hat.png" })
        })

        describe("createAssetReferences", () => {
          it("creates a reference", async () => {
            const data = reference(shirt.id, "brand", "brand_1")
            const created = await service.createAssetReferences(data)

            expect(created).toEqual(
              expect.objectContaining({
                ...data,
                id: expect.stringMatching(/^assetref_/),
              })
            )
            expect(await listTriples()).toEqual([data])

            const { references } = await service.retrieveAsset(shirt.id, {
              relations: ["references"],
            })
            expect(references).toEqual([
              expect.objectContaining({ id: created.id }),
            ])
          })

          it("throws if the reference already exists", async () => {
            const data = reference(shirt.id, "brand", "brand_1")
            await service.createAssetReferences(data)

            const err = await service
              .createAssetReferences([
                reference(hat.id, "brand", "brand_1"),
                data,
              ])
              .catch((e) => e)

            expect(err.type).toEqual(MedusaError.Types.INVALID_DATA)
            expect(err.message).toEqual(
              `Asset reference with asset_id: ${shirt.id}, reference: brand, reference_id: brand_1, already exists.`
            )
            expect(await listTriples()).toEqual([data])
          })

          it("creates nothing if one of the assets doesn't exist", async () => {
            const err = await service
              .createAssetReferences([
                reference(shirt.id, "brand", "brand_1"),
                reference("asset_missing", "brand", "brand_1"),
              ])
              .catch((e) => e)

            expect(err.type).toEqual(MedusaError.Types.NOT_FOUND)
            expect(err.message).toEqual(
              "You tried to set relationship asset_id: asset_missing, but such entity does not exist"
            )
            expect(await listTriples()).toEqual([])
          })
        })

        describe("listAssetReferences", () => {
          it("filters and counts the references", async () => {
            await service.createAssetReferences([
              reference(shirt.id, "brand", "brand_1"),
              reference(shirt.id, "product", "prod_1"),
              reference(hat.id, "product", "prod_1"),
              reference(hat.id, "product", "prod_2"),
            ])

            expect(await listTriples({ asset_id: shirt.id })).toHaveLength(2)
            expect(await listTriples({ reference: "product" })).toHaveLength(3)
            expect(
              await listTriples({
                reference: "product",
                reference_id: ["prod_2"],
              })
            ).toEqual([reference(hat.id, "product", "prod_2")])

            const [page, count] = await service.listAndCountAssetReferences(
              { reference: "product" },
              { take: 1 }
            )
            expect(page).toHaveLength(1)
            expect(count).toEqual(3)
          })
        })

        describe("deleteAssetReferences", () => {
          let ids: string[]

          beforeEach(async () => {
            const created = await service.createAssetReferences([
              reference(shirt.id, "brand", "brand_1"),
              reference(shirt.id, "product", "prod_1"),
              reference(shirt.id, "product", "prod_2"),
              reference(hat.id, "product", "prod_1"),
            ])
            ids = created.map((r) => r.id)
          })

          it("deletes by ID permanently", async () => {
            await service.deleteAssetReferences(ids[0])
            await service.deleteAssetReferences([ids[1], ids[2]])

            expect(
              (
                await service.listAssetReferences({}, { withDeleted: true })
              ).map((r) => r.id)
            ).toEqual([ids[3]])
          })

          it("deletes by the referencing records", async () => {
            await service.deleteAssetReferences({
              reference: "product",
              reference_id: "prod_1",
            })
            expect(await listTriples()).toEqual([
              reference(shirt.id, "brand", "brand_1"),
              reference(shirt.id, "product", "prod_2"),
            ])

            await service.deleteAssetReferences({
              reference: "product",
              reference_id: ["prod_1", "prod_2"],
            })
            expect(await listTriples()).toEqual([
              reference(shirt.id, "brand", "brand_1"),
            ])
          })

          it("deletes by asset, or by any of several filters", async () => {
            await service.deleteAssetReferences({ asset_id: hat.id })
            expect(await listTriples({ asset_id: hat.id })).toEqual([])
            expect(await listTriples()).toHaveLength(3)

            await service.deleteAssetReferences([
              { reference: "brand", reference_id: "brand_1" },
              { reference: "product", reference_id: "prod_2" },
            ])
            expect(await listTriples()).toEqual([
              reference(shirt.id, "product", "prod_1"),
            ])
          })

          it("does nothing if there are no matching references", async () => {
            await service.deleteAssetReferences("assetref_missing")
            await service.deleteAssetReferences([])
            await service.deleteAssetReferences({
              reference: "product",
              reference_id: [],
            })
            await service.deleteAssetReferences({
              reference: "brand",
              reference_id: "prod_1",
            })

            expect(await listTriples()).toHaveLength(4)
          })
        })

        describe("listAssetReferenceCounts", () => {
          it("groups the counts by asset and data model", async () => {
            await service.createAssetReferences([
              reference(shirt.id, "brand", "brand_1"),
              reference(shirt.id, "product", "prod_1"),
              reference(shirt.id, "product", "prod_2"),
              reference(hat.id, "product", "prod_1"),
            ])

            const counts = await service.listAssetReferenceCounts({
              asset_id: [shirt.id, hat.id, "asset_missing"],
            })

            expect(counts).toHaveLength(3)
            expect(counts).toEqual(
              expect.arrayContaining([
                { asset_id: shirt.id, reference: "product", count: 2 },
                { asset_id: shirt.id, reference: "brand", count: 1 },
                { asset_id: hat.id, reference: "product", count: 1 },
              ])
            )
            expect(
              await service.listAssetReferenceCounts({ asset_id: hat.id })
            ).toEqual([{ asset_id: hat.id, reference: "product", count: 1 }])
          })

          it("returns nothing for assets without references", async () => {
            expect(
              await service.listAssetReferenceCounts({ asset_id: shirt.id })
            ).toEqual([])
            expect(
              await service.listAssetReferenceCounts({ asset_id: [] })
            ).toEqual([])
          })
        })

        describe("deleting the files of referenced assets", () => {
          const expectBlocked = async (keys: string[], message: string) => {
            const spy = jest.spyOn(service.getProvider(), "delete")
            const err = await service.deleteFiles(keys).catch((e) => e)

            expect(err.type).toEqual(MedusaError.Types.NOT_ALLOWED)
            expect(err.message).toEqual(message)
            expect(spy).not.toHaveBeenCalled()
            expect(await service.listAssets()).toHaveLength(2)
            expect(await storedContent("shirt.png")).toEqual(toBase64("héllo"))
            expect(await storedContent("hat.png")).toEqual(toBase64("héllo"))
          }

          it("is blocked until the reference is removed", async () => {
            const { id } = await service.createAssetReferences(
              reference(shirt.id, "product", "prod_1")
            )

            await expectBlocked(
              [shirt.file_id, hat.file_id],
              `The file "shirt.png" can't be deleted because it's used by 1 product. Remove it from them first.`
            )

            await service.deleteAssetReferences(id)
            await service.deleteFiles([shirt.file_id, hat.file_id])

            expect(await service.listAssets()).toHaveLength(0)
            expect(await storedContent("shirt.png")).toEqual("")
          })

          it("explains what uses each asset", async () => {
            await service.createAssetReferences([
              reference(shirt.id, "brand", "brand_1"),
              reference(shirt.id, "product", "prod_1"),
              reference(shirt.id, "product", "prod_2"),
            ])

            const shirtMessage = `The file "shirt.png" can't be deleted because it's used by 2 products and 1 brand. Remove it from them first.`
            await expectBlocked([shirt.file_id], shirtMessage)

            await service.createAssetReferences([
              reference(hat.id, "product_category", "pcat_1"),
              reference(hat.id, "product_category", "pcat_2"),
              reference(hat.id, "brand", "brand_1"),
              reference(hat.id, "product", "prod_1"),
            ])
            await expectBlocked(
              [shirt.file_id, hat.file_id],
              `The file "hat.png" can't be deleted because it's used by 2 product categories, 1 brand and 1 product. Remove it from them first. ${shirtMessage}`
            )
          })

          it("reports a provider mismatch before the references", async () => {
            await service.createAssetReferences(
              reference(shirt.id, "product", "prod_1")
            )
            await moveToOtherProvider(shirt.id)

            await expectBlocked(
              [shirt.file_id],
              `The active file provider is ${PROVIDER_ID}, so it can't access the files of the following assets: ${shirt.id} (stored by ${OTHER_PROVIDER_ID})`
            )
          })

          it("makes a reference that is created while the assets are deleted fail", async () => {
            const references = (service as any).assetReferenceService_
            const deleteReferences = references.delete.bind(references)
            let creation!: Promise<any>
            jest
              .spyOn(references, "delete")
              .mockImplementation(async (...args) => {
                // The assets are locked at this point, so the creation waits for the deletion.
                creation = service
                  .createAssetReferences(
                    reference(shirt.id, "brand", "brand_1")
                  )
                  .catch((e) => e)
                await sleep(200)
                return await deleteReferences(...args)
              })

            await service.deleteFiles(shirt.file_id)

            expect((await creation).type).toEqual(MedusaError.Types.NOT_FOUND)
            expect(await service.listAssetReferences()).toEqual([])
            expect(await service.listAssets({ id: shirt.id })).toEqual([])
          })

          it("deletes a reference that was created while the provider deleted the file", async () => {
            const provider = service.getProvider()
            const deleteFile = provider.delete.bind(provider)
            jest.spyOn(provider, "delete").mockImplementation(async (files) => {
              await service.createAssetReferences(
                reference(shirt.id, "product", "prod_1")
              )
              return await deleteFile(files)
            })

            await service.deleteFiles(shirt.file_id)

            expect(await service.listAssetReferences()).toEqual([])
            expect(await service.listAssets({ id: shirt.id })).toEqual([])
          })
        })
      })
    })
  },
})
