import {
  CreateProductDTO,
  CreateProductVariantDTO,
  IProductModuleService,
  ProductDTO,
  ProductVariantDTO,
  UpdateProductVariantDTO,
} from "@medusajs/framework/types"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { setTimeout } from "timers/promises"
import { trackOverlappingQueries } from "../../__fixtures__/track-overlapping-queries"

jest.setTimeout(30000)

moduleIntegrationTestRunner<IProductModuleService>({
  moduleName: Modules.PRODUCT,
  testSuite: ({ service, MikroOrmWrapper }) => {
    describe("ProductModuleService product variants", () => {
      let variantOne: ProductVariantDTO
      let variantTwo: ProductVariantDTO
      let productOne: ProductDTO
      let productTwo: ProductDTO

      beforeEach(async () => {
        productOne = await service.createProducts({
          id: "product-1",
          title: "product 1",
          status: ProductStatus.PUBLISHED,
          options: [
            {
              title: "size",
              values: ["large", "small"],
            },
            {
              title: "color",
              values: ["red", "blue"],
            },
          ],
        } as CreateProductDTO)

        productTwo = await service.createProducts({
          id: "product-2",
          title: "product 2",
          status: ProductStatus.PUBLISHED,
        } as CreateProductDTO)

        variantOne = await service.createProductVariants({
          id: "test-1",
          title: "variant 1",
          product_id: productOne.id,
          options: { size: "large", color: "red" },
        } as CreateProductVariantDTO)

        variantTwo = await service.createProductVariants({
          id: "test-2",
          title: "variant",
          product_id: productTwo.id,
        } as CreateProductVariantDTO)

        jest.clearAllMocks()
      })

      describe("variant images", () => {
        let product: ProductDTO
        let variants: ProductVariantDTO[]

        const listImages = async (variantId: string) => {
          const [variant] = await service.listProductVariants(
            { id: variantId },
            { relations: ["images"] }
          )
          return variant.images!
        }

        beforeEach(async () => {
          product = await service.createProducts({
            title: "product with variant images",
            options: [{ title: "size", values: ["s", "m"] }],
            images: [
              { url: "https://via.placeholder.com/100" },
              { url: "https://via.placeholder.com/200" },
            ],
          } as CreateProductDTO)

          variants = await service.createProductVariants(
            ["s", "m"].map((size) => ({
              title: size,
              product_id: product.id,
              options: { size },
            })) as CreateProductVariantDTO[]
          )

          await service.addImageToVariant([
            { variant_id: variants[1].id, image_id: product.images[1].id },
          ])
        })

        it("should not load the variants linked to the images", async () => {
          const images = await listImages(variants[1].id)

          expect(images).toHaveLength(2)
          for (const image of images) {
            expect(image).not.toHaveProperty("variants")
          }
        })

        it("should return an image to all variants when it's only linked to a deleted variant", async () => {
          expect(await listImages(variants[0].id)).toHaveLength(1)

          await service.softDeleteProductVariants([variants[1].id])

          expect(await listImages(variants[0].id)).toHaveLength(2)
        })

        it("should return an image to all variants when its link is soft-deleted", async () => {
          await MikroOrmWrapper.forkManager().execute(
            `update product_variant_product_image set deleted_at = now()`
          )

          expect(await listImages(variants[0].id)).toHaveLength(2)
        })
      })

      describe("variant image associations", () => {
        let product: ProductDTO
        let variants: ProductVariantDTO[]

        const getLinks = async () =>
          await MikroOrmWrapper.forkManager().execute(
            `select id, variant_id, image_id from product_variant_product_image where deleted_at is null`
          )

        beforeEach(async () => {
          product = await service.createProducts({
            title: "product with variant images",
            options: [{ title: "size", values: ["s", "m"] }],
            images: [
              { url: "https://via.placeholder.com/100" },
              { url: "https://via.placeholder.com/200" },
              { url: "https://via.placeholder.com/300" },
            ],
          } as CreateProductDTO)

          variants = await service.createProductVariants([
            {
              title: "s",
              product_id: product.id,
              options: { size: "s" },
            },
            {
              title: "m",
              product_id: product.id,
              options: { size: "m" },
            },
          ] as CreateProductVariantDTO[])
        })

        it("should not create another link when adding an image the variant already has", async () => {
          const pair = {
            variant_id: variants[0].id,
            image_id: product.images[1].id,
          }
          const newPair = {
            variant_id: variants[0].id,
            image_id: product.images[2].id,
          }

          const [first] = await service.addImageToVariant([pair])
          const repeated = await service.addImageToVariant([pair])
          const mixed = await service.addImageToVariant([newPair, pair])

          const links = await getLinks()
          expect(links).toHaveLength(2)
          expect(links).toEqual(
            expect.arrayContaining([
              { id: first.id, ...pair },
              expect.objectContaining(newPair),
            ])
          )
          expect(repeated).toEqual([first])
          expect(mixed.map((link) => link.id).sort()).toEqual(
            links.map((link) => link.id).sort()
          )
        })

        it("should reuse the link that a concurrent request is creating for the same pair", async () => {
          const pair = {
            variant_id: variants[0].id,
            image_id: product.images[1].id,
          }

          const manager = MikroOrmWrapper.forkManager()
          await manager.begin()
          await manager.execute(
            `insert into product_variant_product_image (id, variant_id, image_id) values ('pvpi_concurrent', ?, ?)`,
            [pair.variant_id, pair.image_id]
          )

          const pendingAdd = service.addImageToVariant([pair])
          await setTimeout(200)
          await manager.commit()

          expect(await pendingAdd).toEqual([{ id: "pvpi_concurrent" }])
          expect(await getLinks()).toEqual([{ id: "pvpi_concurrent", ...pair }])
        })

        it("should throw when the image doesn't exist", async () => {
          await expect(
            service.addImageToVariant([
              { variant_id: variants[0].id, image_id: "img_missing" },
            ])
          ).rejects.toThrow("such entity does not exist")
        })

        it("should create a single link when the same pair is passed more than once", async () => {
          const pair = {
            variant_id: variants[0].id,
            image_id: product.images[1].id,
          }

          const result = await service.addImageToVariant([pair, pair])

          expect(await getLinks()).toEqual([{ id: result[0].id, ...pair }])
          expect(result).toHaveLength(1)
        })
      })

      describe("listAndCountVariants", () => {
        it("should return variants and count queried by ID", async () => {
          const results = await service.listAndCountProductVariants({
            id: variantOne.id,
          })

          expect(results[1]).toEqual(1)
          expect(results[0]).toEqual([
            expect.objectContaining({
              id: variantOne.id,
            }),
          ])
        })

        it("should retrieve variant images including product images not associated with other variants", async () => {
          // Create a product with multiple images
          const productWithMultipleImages = await service.createProducts({
            id: "product-multiple-images",
            title: "product with multiple images",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "size",
                values: ["large", "small"],
              },
              {
                title: "color",
                values: ["red", "blue"],
              },
            ],
            images: [
              {
                url: "https://via.placeholder.com/100",
              },
              {
                url: "https://via.placeholder.com/200",
              },
              {
                url: "https://via.placeholder.com/300",
              },
            ],
          } as CreateProductDTO)

          // Create two variants
          const variant1 = await service.createProductVariants({
            id: "variant-1-multiple-images",
            title: "variant 1",
            product_id: productWithMultipleImages.id,
            options: { size: "large", color: "red" },
          } as CreateProductVariantDTO)

          const variant2 = await service.createProductVariants({
            id: "variant-2-multiple-images",
            title: "variant 2",
            product_id: productWithMultipleImages.id,
            options: { size: "small", color: "blue" },
          } as CreateProductVariantDTO)

          await service.addImageToVariant([
            // Associate first image with variant1 only
            {
              image_id: productWithMultipleImages.images[1].id,
              variant_id: variant1.id,
            },
            // Associate second image with variant2 only
            {
              image_id: productWithMultipleImages.images[2].id,
              variant_id: variant2.id,
            },
          ])

          const variant1Results = await service.listProductVariants(
            {
              id: variant1.id,
            },
            {
              relations: ["images"],
            }
          )

          expect(variant1Results[0].images).toHaveLength(2)
          expect(variant1Results[0].images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[0].id, // general product image
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[1].id, // variant image
              }),
            ])
          )

          const bothVariantsResults = await service.listProductVariants(
            {
              id: [variant1.id, variant2.id],
            },
            {
              relations: ["images"],
            }
          )

          expect(bothVariantsResults[0].images).toHaveLength(2)
          expect(bothVariantsResults[1].images).toHaveLength(2)

          expect(bothVariantsResults).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: variant1.id,
                images: expect.arrayContaining([
                  expect.objectContaining({
                    id: productWithMultipleImages.images[0].id, // general product image
                  }),
                  expect.objectContaining({
                    id: productWithMultipleImages.images[1].id, // general product image
                  }),
                ]),
              }),
              expect.objectContaining({
                id: variant2.id,
                images: expect.arrayContaining([
                  expect.objectContaining({
                    id: productWithMultipleImages.images[0].id, // general product image
                  }),
                  expect.objectContaining({
                    id: productWithMultipleImages.images[2].id, // variant image
                  }),
                ]),
              }),
            ])
          )

          await service.removeImageFromVariant([
            {
              variant_id: variant1.id,
              image_id: productWithMultipleImages.images[1].id,
            },
          ])

          const variant1AfterRemove = await service.listProductVariants(
            {
              id: variant1.id,
            },
            {
              relations: ["images"],
            }
          )

          expect(variant1AfterRemove[0].images).toHaveLength(2)
          expect(variant1AfterRemove[0].images).toEqual(
            expect.arrayContaining([
              // this variant doesn't have scoped images - only 2 general images
              expect.objectContaining({
                id: productWithMultipleImages.images[0].id, // onlyoriginal general product image
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[1].id, // became general product image after unassignneent from variant
              }),
            ])
          )

          const product = await service.retrieveProduct(
            productWithMultipleImages.id,
            {
              relations: ["images"],
            }
          )

          expect(product.images).toHaveLength(3)
          expect(product.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[0].id,
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[1].id,
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[2].id,
              }),
            ])
          )

          // variant2 after image is removed from variant1
          const variant2AfterRemove = await service.listProductVariants(
            {
              id: variant2.id,
            },
            {
              relations: ["images"],
            }
          )

          expect(variant2AfterRemove[0].images).toHaveLength(3)
          expect(variant2AfterRemove[0].images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[0].id, // general product image
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[1].id, // general product image
              }),
              expect.objectContaining({
                id: productWithMultipleImages.images[2].id,
              }),
            ])
          )

          await service.removeImageFromVariant([
            {
              variant_id: variant2.id,
              image_id: productWithMultipleImages.images[2].id,
            },
          ])

          const productAfterRemove = await service.retrieveProduct(
            productWithMultipleImages.id,
            {
              relations: ["images"],
            }
          )
          expect(productAfterRemove.images).toHaveLength(3)
          expect(productAfterRemove.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[0].id,
              }),
            ])
          )
          expect(productAfterRemove.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[1].id,
              }),
            ])
          )
          expect(productAfterRemove.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithMultipleImages.images[2].id,
              }),
            ])
          )

          const bothVariantsAfterRemove = await service.listProductVariants(
            {
              id: [variant1.id, variant2.id],
            },
            {
              relations: ["images"],
            }
          )

          expect(bothVariantsAfterRemove[0].images).toHaveLength(3)
          expect(bothVariantsAfterRemove[1].images).toHaveLength(3)

          const imageeIds = productWithMultipleImages.images.map((i) => i.id)

          expect(bothVariantsAfterRemove[0].images.map((i) => i.id)).toEqual(
            expect.arrayContaining(imageeIds)
          )
          expect(bothVariantsAfterRemove[1].images.map((i) => i.id)).toEqual(
            expect.arrayContaining(imageeIds)
          )
        })

        it("should return variants and count based on the options and filter parameter", async () => {
          let results = await service.listAndCountProductVariants(
            {
              id: variantOne.id,
            },
            {
              take: 1,
            }
          )

          expect(results[1]).toEqual(1)
          expect(results[0]).toEqual([
            expect.objectContaining({
              id: variantOne.id,
            }),
          ])

          results = await service.listAndCountProductVariants({}, { take: 1 })

          expect(results[1]).toEqual(2)

          results = await service.listAndCountProductVariants(
            {},
            { take: 1, skip: 1 }
          )

          expect(results[1]).toEqual(2)
          expect(results[0]).toEqual([
            expect.objectContaining({
              id: variantTwo.id,
            }),
          ])
        })

        it("should return only requested fields and relations for variants", async () => {
          const results = await service.listAndCountProductVariants(
            {
              id: variantOne.id,
            },
            {
              select: ["id", "title", "product.title"] as any,
              relations: ["product"],
            }
          )

          expect(results[1]).toEqual(1)
          expect(results[0]).toEqual([
            expect.objectContaining({
              id: "test-1",
              title: "variant 1",
              // TODO: investigate why this is returning more than the expected results
              product: expect.objectContaining({
                id: "product-1",
                title: "product 1",
              }),
            }),
          ])
        })
      })

      describe("retrieveVariant", () => {
        it("should return the requested variant", async () => {
          const result = await service.retrieveProductVariant(variantOne.id)

          expect(result).toEqual(
            expect.objectContaining({
              id: "test-1",
              title: "variant 1",
            })
          )
        })

        it("should return requested attributes when requested through config", async () => {
          const result = await service.retrieveProductVariant(variantOne.id, {
            select: ["id", "title", "product.title"] as any,
            relations: ["product"],
          })

          expect(result).toEqual(
            expect.objectContaining({
              id: "test-1",
              title: "variant 1",
              product: expect.objectContaining({
                id: "product-1",
                title: "product 1",
              }),
            })
          )
        })

        it("should throw an error when a variant with ID does not exist", async () => {
          let error

          try {
            await service.retrieveProductVariant("does-not-exist")
          } catch (e) {
            error = e
          }

          expect(error.message).toEqual(
            "ProductVariant with id: does-not-exist was not found"
          )
        })
      })

      describe("updateVariants", () => {
        it("should update the title of the variant successfully", async () => {
          await service.upsertProductVariants([
            {
              id: variantOne.id,
              title: "new test",
            },
          ])

          const productVariant = await service.retrieveProductVariant(
            variantOne.id
          )
          expect(productVariant.title).toEqual("new test")
        })

        it("should delete one metadata field without removing the others", async () => {
          await service.updateProductVariants(variantOne.id, {
            metadata: {
              keep: "value",
              remove: "value",
            },
          })

          await service.updateProductVariants(variantOne.id, {
            metadata: {
              remove: "",
            },
          })

          const productVariant = await service.retrieveProductVariant(
            variantOne.id
          )

          expect(productVariant.metadata).toEqual({
            keep: "value",
          })
        })

        it("should update scalar fields without altering the variant's options", async () => {
          // A scalar-only update (no `options` in the payload) skips the option
          // resolution/uniqueness/relation-reconcile path. This must NOT wipe or
          // change the variant's existing option assignments.
          const before = await service.retrieveProductVariant(variantOne.id, {
            relations: ["options"],
          })

          await service.updateProductVariants(variantOne.id, {
            title: "scalar-only update",
            sku: "scalar-only-sku",
          })

          const after = await service.retrieveProductVariant(variantOne.id, {
            relations: ["options"],
          })

          expect(after.title).toEqual("scalar-only update")
          expect(after.sku).toEqual("scalar-only-sku")
          // Options preserved unchanged.
          expect(after.options?.map((o) => o.id).sort()).toEqual(
            before.options?.map((o) => o.id).sort()
          )
        })

        it("should do a partial update on the options of a variant successfully", async () => {
          await service.updateProductVariants(variantOne.id, {
            options: { size: "small", color: "red" },
          })

          const productVariant = await service.retrieveProductVariant(
            variantOne.id,
            {
              relations: ["options"],
            }
          )

          expect(productVariant.options).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                value: "small",
              }),
              expect.objectContaining({
                value: "red",
              }),
            ])
          )
        })

        it("should keep the options of a variant when updating with an empty options map", async () => {
          await service.updateProductVariants(
            { id: variantOne.id, product_id: productOne.id },
            { title: "updated variant", options: {} }
          )

          const productVariant = await service.retrieveProductVariant(
            variantOne.id,
            { relations: ["options"] }
          )

          expect(productVariant.title).toEqual("updated variant")
          expect(productVariant.options).toHaveLength(2)
        })

        it("should update the variant matched by the selector even when the data contains another id", async () => {
          const otherVariant = await service.createProductVariants({
            title: "other variant",
            product_id: productOne.id,
            options: { size: "small", color: "blue" },
          } as CreateProductVariantDTO)

          const updated = await service.updateProductVariants(
            { id: variantOne.id, product_id: productOne.id },
            { id: otherVariant.id, title: "updated" } as UpdateProductVariantDTO
          )

          expect(updated).toEqual([
            expect.objectContaining({ id: variantOne.id, title: "updated" }),
          ])

          const [selected, other] = await Promise.all([
            service.retrieveProductVariant(variantOne.id),
            service.retrieveProductVariant(otherVariant.id),
          ])

          expect(selected.title).toEqual("updated")
          expect(other.title).toEqual("other variant")
        })

        it("should update the variant matching the given id even when the data contains another id", async () => {
          const otherVariant = await service.createProductVariants({
            title: "other variant",
            product_id: productOne.id,
            options: { size: "small", color: "blue" },
          } as CreateProductVariantDTO)

          await service.updateProductVariants(variantOne.id, {
            id: otherVariant.id,
            title: "updated",
          } as UpdateProductVariantDTO)

          const [selected, other] = await Promise.all([
            service.retrieveProductVariant(variantOne.id),
            service.retrieveProductVariant(otherVariant.id),
          ])

          expect(selected.title).toEqual("updated")
          expect(other.title).toEqual("other variant")
        })

        it("should throw an error when an id does not exist", async () => {
          let error

          try {
            await service.updateProductVariants("does-not-exist", {})
          } catch (e) {
            error = e
          }

          expect(error.message).toEqual(
            `Cannot update non-existing variants with ids: does-not-exist`
          )
        })
      })

      describe("createVariants", () => {
        it("should create variants successfully", async () => {
          jest.clearAllMocks()

          const data: CreateProductVariantDTO = {
            title: "variant 3",
            product_id: productOne.id,
            options: { size: "small", color: "blue" },
          }

          const variant = await service.createProductVariants(data)

          expect(variant).toEqual(
            expect.objectContaining({
              title: "variant 3",
              product_id: productOne.id,
              options: expect.arrayContaining([
                expect.objectContaining({
                  value: "small",
                }),
                expect.objectContaining({
                  value: "blue",
                }),
              ]),
            })
          )
        })

        it("should create variants without running overlapping queries on the transaction client", async () => {
          const tracker = trackOverlappingQueries()
          let variants: ProductVariantDTO[]
          try {
            variants = await service.createProductVariants([
              {
                title: "variant 3",
                product_id: productOne.id,
                options: { size: "small", color: "blue" },
              },
              {
                title: "variant 4",
                product_id: productOne.id,
                options: { size: "large", color: "blue" },
              },
            ])
          } finally {
            tracker.restore()
          }

          expect(tracker.overlapping).toEqual([])
          expect(variants).toEqual([
            expect.objectContaining({ title: "variant 3" }),
            expect.objectContaining({ title: "variant 4" }),
          ])
        })

        it("should correctly associate variants with own product options", async () => {
          jest.clearAllMocks()
          const productThree = await service.createProducts({
            id: "product-3",
            title: "product 3",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "size",
                values: ["large", "small"],
              },
              {
                title: "color",
                values: ["red", "yellow"],
              },
            ],
          } as CreateProductDTO)

          const data: CreateProductVariantDTO[] = [
            {
              title: "new variant",
              product_id: productOne.id,
              options: { size: "small", color: "red" },
            },
            {
              title: "new variant",
              product_id: productThree.id,
              options: { size: "small", color: "yellow" },
            },
          ]

          const variants = await service.createProductVariants(data)

          expect(variants).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "new variant",
                product_id: productOne.id,
                options: expect.arrayContaining([
                  expect.objectContaining({
                    id: productOne.options
                      .find((o) => o.title === "size")
                      ?.values?.find((v) => v.value === "small")?.id,
                    value: "small",
                  }),
                  expect.objectContaining({
                    id: productOne.options
                      .find((o) => o.title === "color")
                      ?.values?.find((v) => v.value === "red")?.id,
                    value: "red",
                  }),
                ]),
              }),
              expect.objectContaining({
                title: "new variant",
                product_id: productThree.id,
                options: expect.arrayContaining([
                  expect.objectContaining({
                    id: productThree.options
                      .find((o) => o.title === "size")
                      ?.values?.find((v) => v.value === "small")?.id,
                    value: "small",
                  }),
                  expect.objectContaining({
                    id: productThree.options
                      .find((o) => o.title === "color")
                      ?.values?.find((v) => v.value === "yellow")?.id,
                    value: "yellow",
                  }),
                ]),
              }),
            ])
          )
        })

        it("should throw if there is an existing variant with same options combination", async () => {
          let error

          const productFour = await service.createProducts({
            id: "product-4",
            title: "product 4",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "size",
                values: ["large", "small"],
              },
              {
                title: "color",
                values: ["red", "blue"],
              },
            ],
          } as CreateProductDTO)

          const data: CreateProductVariantDTO[] = [
            {
              title: "new variant",
              product_id: productFour.id,
              options: { size: "small", color: "red" },
            },
          ]

          const [variant] = await service.createProductVariants(data)

          expect(variant).toEqual(
            expect.objectContaining({
              title: "new variant",
              product_id: productFour.id,
              options: expect.arrayContaining([
                expect.objectContaining({
                  id: productFour.options
                    .find((o) => o.title === "size")
                    ?.values?.find((v) => v.value === "small")?.id,
                  value: "small",
                }),
                expect.objectContaining({
                  id: productFour.options
                    .find((o) => o.title === "color")
                    ?.values?.find((v) => v.value === "red")?.id,
                  value: "red",
                }),
              ]),
            })
          )

          try {
            await service.createProductVariants([
              {
                title: "new variant",
                product_id: productFour.id,
                options: { size: "small", color: "red" },
              },
            ] as CreateProductVariantDTO[])
          } catch (e) {
            error = e
          }

          expect(error.message).toEqual(
            `Variant (${variant.title}) with provided options already exists.`
          )
        })

        it("should throw if there is an existing variant with same options combination (on update)", async () => {
          const productFour = await service.createProducts({
            id: "product-4",
            title: "product 4",
            status: ProductStatus.PUBLISHED,
            options: [
              {
                title: "size",
                values: ["large", "small"],
              },
              {
                title: "color",
                values: ["red", "blue"],
              },
            ],
            variants: [
              {
                title: "new variant 1",
                options: { size: "small", color: "red" },
              },
              {
                title: "new variant 2",
                options: { size: "small", color: "blue" },
              },
            ],
          } as CreateProductDTO)

          const error = await service
            .updateProductVariants(
              productFour.variants.find((v) => v.title === "new variant 2")!.id,
              {
                options: { size: "small", color: "red" },
              } as UpdateProductVariantDTO
            )
            .catch((err) => err)

          expect(error.message).toEqual(
            `Variant (new variant 1) with provided options already exists.`
          )
        })
      })

      describe("softDelete variant", () => {
        it("should soft delete a variant and its relations", async () => {
          const beforeDeletedVariants = await service.listProductVariants(
            { id: variantOne.id },
            {
              relations: ["options"],
            }
          )

          await service.softDeleteProductVariants([variantOne.id])
          const deletedVariants = await service.listProductVariants(
            { id: variantOne.id },
            {
              relations: ["options"],
              withDeleted: true,
            }
          )

          expect(deletedVariants).toHaveLength(1)
          expect(deletedVariants[0].deleted_at).not.toBeNull()

          for (const variantOption of deletedVariants[0].options) {
            expect(variantOption?.deleted_at).toBeNull()
          }
        })

        it("should soft delete and restore the variant's image links, but not the images", async () => {
          const product = await service.createProducts({
            title: "product with images",
            options: [{ title: "size", values: ["s", "m"] }],
            images: [{ url: "image-1" }, { url: "image-2" }],
          } as CreateProductDTO)
          const [variant, otherVariant] = await service.createProductVariants(
            ["s", "m"].map((size) => ({
              title: size,
              product_id: product.id,
              options: { size },
            })) as CreateProductVariantDTO[]
          )
          await service.addImageToVariant([
            { variant_id: variant.id, image_id: product.images[0].id },
            { variant_id: variant.id, image_id: product.images[1].id },
            { variant_id: otherVariant.id, image_id: product.images[0].id },
          ])

          const countActiveLinks = async (variantId: string) => {
            const links = await MikroOrmWrapper.forkManager().execute(
              `select id from product_variant_product_image where variant_id = ? and deleted_at is null`,
              [variantId]
            )
            return links.length
          }

          await service.softDeleteProductVariants([variant.id])

          expect(await countActiveLinks(variant.id)).toEqual(0)
          expect(await countActiveLinks(otherVariant.id)).toEqual(1)
          expect(
            await service.listProductImages({ product_id: product.id })
          ).toHaveLength(2)

          await service.restoreProductVariants([variant.id])

          expect(await countActiveLinks(variant.id)).toEqual(2)
          expect(await countActiveLinks(otherVariant.id)).toEqual(1)
        })
      })
    })
  },
})
