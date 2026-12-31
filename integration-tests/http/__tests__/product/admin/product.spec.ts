import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  deleteProductsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/core-flows"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import {
  getPricelistFixture,
  getProductFixture,
} from "../../../../helpers/fixtures"

jest.setTimeout(50000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let baseProduct
    let proposedProduct
    let publishedProduct
    let deletedProduct

    let baseCollection
    let publishedCollection

    let baseType
    let baseTag1
    let baseTag2
    let newTag

    let shippingProfile

    const uploadedFileIds: string[] = []

    const createAsset = async () => {
      const { id, asset } = await getContainer()
        .resolve(Modules.FILE)
        .createFiles({
          filename: "shirt.png",
          mimeType: "image/png",
          content: Buffer.from("shirt").toString("base64"),
          access: "public",
        })
      uploadedFileIds.push(id)
      return asset!
    }

    const retrieveImageAssets = async (productId: string) => {
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product",
          fields: ["images.id", "images.url", "images.asset.id"],
          filters: { id: productId },
        })

      return data[0].images.map((image) => ({
        url: image.url,
        asset_id: image.asset?.id,
      }))
    }

    const retrieveReferences = async (assetId: string) =>
      (await api.get(`/admin/assets/${assetId}/references`, adminHeaders)).data
        .references

    afterEach(async () => {
      // Removes the files that the local provider wrote to disk.
      const fileModule = getContainer().resolve(Modules.FILE)
      const fileIds = uploadedFileIds.splice(0)
      const assets = await fileModule.listAssets({ file_id: fileIds })
      await fileModule.deleteAssetReferences({
        asset_id: assets.map((asset) => asset.id),
      })
      await fileModule.deleteFiles(fileIds)
    })

    beforeAll(async () => {
      await createAdminUser(dbConnection, adminHeaders, getContainer())

      baseCollection = (
        await api.post(
          "/admin/collections",
          { title: "base-collection" },
          adminHeaders
        )
      ).data.collection

      publishedCollection = (
        await api.post(
          "/admin/collections",
          { title: "proposed-collection" },
          adminHeaders
        )
      ).data.collection

      baseType = (
        await api.post(
          "/admin/product-types",
          { value: "test-type" },
          adminHeaders
        )
      ).data.product_type

      baseTag1 = (
        await api.post("/admin/product-tags", { value: "123" }, adminHeaders)
      ).data.product_tag

      baseTag2 = (
        await api.post("/admin/product-tags", { value: "456" }, adminHeaders)
      ).data.product_tag

      newTag = (
        await api.post(
          "/admin/product-tags",
          { value: "new-tag" },
          adminHeaders
        )
      ).data.product_tag

      shippingProfile = (
        await api.post(
          `/admin/shipping-profiles`,
          { name: "default", type: "default" },
          adminHeaders
        )
      ).data.shipping_profile

      baseProduct = (
        await api.post(
          "/admin/products",
          getProductFixture({
            title: "Base product",
            collection_id: baseCollection.id,
            // BREAKING: Type input changed from {type: {value: string}} to {type_id: string}
            type_id: baseType.id,
            tags: [{ id: baseTag1.id }, { id: baseTag2.id }],
            shipping_profile_id: shippingProfile.id,
            images: [
              {
                url: "image-one",
              },
              {
                url: "image-two",
              },
            ],
          }),
          adminHeaders
        )
      ).data.product

      proposedProduct = (
        await api.post(
          "/admin/products",
          getProductFixture({
            title: "Proposed product",
            status: "proposed",
            tags: [{ id: newTag.id }],
            type_id: baseType.id,
            shipping_profile_id: shippingProfile.id,
          }),
          adminHeaders
        )
      ).data.product

      publishedProduct = (
        await api.post(
          "/admin/products",
          getProductFixture({
            title: "Published product",
            status: "published",
            collection_id: publishedCollection.id,
            tags: [{ id: baseTag1.id }, { id: baseTag2.id }],
            shipping_profile_id: shippingProfile.id,
          }),
          adminHeaders
        )
      ).data.product
      deletedProduct = (
        await api.post(
          "/admin/products",
          getProductFixture({
            title: "Deleted product",
            shipping_profile_id: shippingProfile.id,
          }),
          adminHeaders
        )
      ).data.product
      await api.delete(`/admin/products/${deletedProduct.id}`, adminHeaders)

      await dbUtils.snapshot()
    })

    describe("/admin/products", () => {
      describe("GET /admin/products", () => {
        it("returns a list of products with images ordered by rank", async () => {
          const res = await api.get("/admin/products", adminHeaders)

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                images: expect.arrayContaining([
                  expect.objectContaining({ url: "image-one", rank: 0 }),
                  expect.objectContaining({ url: "image-two", rank: 1 }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products with all statuses when no status or invalid status is provided", async () => {
          const res = await api
            .get("/admin/products", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                status: baseProduct.status,
              }),
              expect.objectContaining({
                id: proposedProduct.id,
                status: proposedProduct.status,
              }),
            ])
          )
        })

        it("returns a list of all products when no query is provided", async () => {
          const res = await api
            .get("/admin/products?q=", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
              }),
              expect.objectContaining({
                id: proposedProduct.id,
              }),
            ])
          )
        })

        // TODO: replace factory with API call
        it.skip("should return prices not in price list for list product endpoint", async () => {
          // await simplePriceListFactory(dbConnection, {
          //   prices: [
          //     {
          //       variant_id: "test-variant",
          //       amount: 100,
          //       currency_code: "usd",
          //     },
          //   ],
          // })

          const res = await api.get(
            "/admin/products?id=test-product",
            adminHeaders
          )

          const prices = res.data.products[0].variants
            .map((v) => v.prices)
            .flat()

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: "test-product",
                status: "draft",
              }),
            ])
          )
          expect(prices).toEqual(
            expect.not.arrayContaining([
              expect.objectContaining({ price_list_id: expect.any(String) }),
            ])
          )
        })

        it("returns a list of products where status is proposed", async () => {
          const payload = {
            status: "proposed",
          }

          await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const response = await api
            .get("/admin/products?status[]=proposed", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                status: "proposed",
              }),
            ])
          )
        })

        it("returns a list of products where status is proposed or published", async () => {
          const notExpected = [
            expect.objectContaining({ status: "draft" }),
            expect.objectContaining({ status: "rejected" }),
            expect.objectContaining({
              id: baseProduct.id,
            }),
          ]

          const response = await api
            .get("/admin/products?status[]=published,proposed", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(2)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: proposedProduct.id,
                status: "proposed",
              }),
              expect.objectContaining({
                id: publishedProduct.id,
                status: "published",
              }),
            ])
          )

          for (const notExpect of notExpected) {
            expect(response.data.products).toEqual(
              expect.not.arrayContaining([notExpect])
            )
          }
        })

        it("returns a list of products where type_id is filtered", async () => {
          const response = await api
            .get(`/admin/products?type_id[]=${baseType.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(2)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                type_id: baseType.id,
              }),
            ])
          )
        })

        it("returns a list of products where id is a list", async () => {
          const response = await api
            .get(
              `/admin/products?id[]=${baseProduct.id},${proposedProduct.id}`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(2)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
              }),
              expect.objectContaining({
                id: proposedProduct.id,
              }),
            ])
          )
        })

        // TODO: Decide how this should be handled in v2
        it.skip("returns a list of products filtered by discount condition id", async () => {
          // const resProd = await api.get("/admin/products", adminHeaders)
          // const prod1 = resProd.data.products[0]
          // const prod2 = resProd.data.products[2]
          // const buildDiscountData = (code, conditionId, products) => {
          //   return {
          //     code,
          //     rule: {
          //       type: DiscountRuleType.PERCENTAGE,
          //       value: 10,
          //       allocation: AllocationType.TOTAL,
          //       conditions: [
          //         {
          //           id: conditionId,
          //           type: DiscountConditionType.PRODUCTS,
          //           operator: DiscountConditionOperator.IN,
          //           product_tags: products,
          //         },
          //       ],
          //     },
          //   }
          // }
          // const discountConditionId = IdMap.getId("discount-condition-prod-1")
          // await simpleDiscountFactory(
          //   dbConnection,
          //   buildDiscountData("code-1", discountConditionId, [prod1.id])
          // )
          // const discountConditionId2 = IdMap.getId("discount-condition-prod-2")
          // await simpleDiscountFactory(
          //   dbConnection,
          //   buildDiscountData("code-2", discountConditionId2, [prod2.id])
          // )
          // let res = await api.get(
          //   `/admin/products?discount_condition_id=${discountConditionId}`,
          //   adminHeaders
          // )
          // expect(res.status).toEqual(200)
          // expect(res.data.products).toHaveLength(1)
          // expect(res.data.products).toEqual(
          //   expect.arrayContaining([expect.objectContaining({ id: prod1.id })])
          // )
          // res = await api.get(
          //   `/admin/products?discount_condition_id=${discountConditionId2}`,
          //   adminHeaders
          // )
          // expect(res.status).toEqual(200)
          // expect(res.data.products).toHaveLength(1)
          // expect(res.data.products).toEqual(
          //   expect.arrayContaining([expect.objectContaining({ id: prod2.id })])
          // )
          // res = await api.get(`/admin/products`, adminHeaders)
          // expect(res.status).toEqual(200)
          // expect(res.data.products).toHaveLength(5)
          // expect(res.data.products).toEqual(
          //   expect.arrayContaining([
          //     expect.objectContaining({ id: prod1.id }),
          //     expect.objectContaining({ id: prod2.id }),
          //   ])
          // )
        })

        it("doesn't expand collection and types", async () => {
          const notExpected = [
            expect.objectContaining({
              collection: expect.any(Object),
              type: expect.any(Object),
            }),
          ]

          // BREAKING: The expand query parameter is no longer supported, instead we use `fields`.
          const response = await api
            .get(
              `/admin/products?status[]=published,proposed&fields=id,status,*tags`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(2)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: proposedProduct.id,
                status: "proposed",
              }),
              expect.objectContaining({
                id: publishedProduct.id,
                status: "published",
              }),
            ])
          )

          for (const notExpect of notExpected) {
            expect(response.data.products).toEqual(
              expect.not.arrayContaining([notExpect])
            )
          }
        })

        it("returns a list of deleted products with free text query", async () => {
          // BREAKING: Comparison operators changed, so eg. `gt` became `$gt`
          const response = await api
            .get(
              `/admin/products?deleted_at[$gt]=01-26-1990&with_deleted=true&q=test`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.count).toEqual(1)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: deletedProduct.id,
              }),
            ])
          )
        })

        it("returns a list of products with free text query and limit", async () => {
          const response = await api
            .get("/admin/products?q=t&limit=2", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products.length).toEqual(2)
        })

        it("returns a list of products with free text query including variant prices", async () => {
          const response = await api
            .get(`/admin/products?q=${baseProduct.description}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const expectedVariantPrices = response.data.products[0].variants
            .map((v) => v.prices)
            .flat(1)

          expect(response.status).toEqual(200)
          expect(expectedVariantPrices).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: expect.stringMatching(/^price_*/),
              }),
              expect.objectContaining({
                id: expect.stringMatching(/^price_*/),
              }),
              expect.objectContaining({
                id: expect.stringMatching(/^price_*/),
              }),
            ])
          )
        })

        it("returns a list of products with free text query and offset", async () => {
          const response = await api
            .get("/admin/products?q=t&offset=1", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products.length).toEqual(2)
        })

        it("returns a list of deleted products", async () => {
          const response = await api
            .get(
              `/admin/products?deleted_at[$gt]=01-26-1990&with_deleted=true`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: deletedProduct.id,
              }),
            ])
          )
        })

        it("returns a list of products in collection", async () => {
          const notExpected = [
            expect.objectContaining({ collection_id: publishedCollection.id }),
          ]

          const response = await api
            .get(
              `/admin/products?collection_id[]=${baseCollection.id}`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                collection_id: baseCollection.id,
              }),
            ])
          )

          for (const notExpect of notExpected) {
            expect(response.data.products).toEqual(
              expect.not.arrayContaining([notExpect])
            )
          }
        })

        it("returns a list of products with tags", async () => {
          const response = await api.get(
            `/admin/products?tag_id[]=${baseProduct.tags[0].id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(2)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                tags: expect.arrayContaining([
                  expect.objectContaining({ id: baseProduct.tags[0].id }),
                ]),
              }),
              expect.objectContaining({
                id: publishedProduct.id,
                // It should be the same tag instance in both products
                tags: expect.arrayContaining([
                  expect.objectContaining({ id: baseProduct.tags[0].id }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products with tags in a collection", async () => {
          const response = await api.get(
            `/admin/products?collection_id[]=${baseCollection.id}&tag_id[]=${baseProduct.tags[0].id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                collection_id: baseCollection.id,
                tags: expect.arrayContaining([
                  expect.objectContaining({ id: baseProduct.tags[0].id }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products with only giftcard in list", async () => {
          const payload = {
            title: "Test Giftcard",
            is_giftcard: true,
            description: "test-giftcard-description",
            options: [{ title: "Denominations", values: ["100"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: {
                  Denominations: "100",
                },
              },
            ],
          }

          await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const response = await api
            .get("/admin/products?is_giftcard=true", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.data.products).toEqual(
            expect.not.arrayContaining([
              expect.objectContaining({ is_giftcard: false }),
            ])
          )

          expect(response.status).toEqual(200)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "Test Giftcard",
                id: expect.stringMatching(/^prod_*/),
                is_giftcard: true,
                description: "test-giftcard-description",
                // profile_id: expect.stringMatching(/^sp_*/),
                options: expect.arrayContaining([
                  expect.objectContaining({
                    title: "Denominations",
                    values: expect.arrayContaining([
                      expect.objectContaining({ value: "100" }),
                    ]),
                    id: expect.stringMatching(/^opt_*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                  }),
                ]),
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    title: "Test variant",
                    id: expect.stringMatching(/^variant_*/),
                    product_id: expect.stringMatching(/^prod_*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                    prices: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.any(String),
                        currency_code: "usd",
                        amount: 100,
                        variant_id: expect.stringMatching(/^variant_*/),
                        created_at: expect.any(String),
                        updated_at: expect.any(String),
                      }),
                    ]),
                    options: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.stringMatching(/^optval_*/),
                        value: "100",
                      }),
                    ]),
                  }),
                ]),
                created_at: expect.any(String),
                updated_at: expect.any(String),
              }),
            ])
          )
        })

        it("returns a list of products not containing a giftcard in list", async () => {
          const payload = {
            title: "Test Giftcard",
            options: [{ title: "Denominations", values: ["100"] }],
            is_giftcard: true,
            description: "test-giftcard-description",
            shipping_profile_id: shippingProfile.id,
          }

          await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const response = await api
            .get("/admin/products?is_giftcard=false", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.data.products).toHaveLength(3)
          expect(response.data.products).toEqual(
            expect.not.arrayContaining([
              expect.objectContaining({ is_giftcard: true }),
            ])
          )
        })

        it("returns a list of products with child entities", async () => {
          const response = await api
            .get("/admin/products?order=created_at", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.data.products).toHaveLength(3)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.id,
                options: expect.arrayContaining([
                  expect.objectContaining({
                    id: expect.stringMatching(/^opt_*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                  }),
                ]),
                images: expect.arrayContaining([
                  expect.objectContaining({
                    id: expect.stringMatching(/^img_*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                  }),
                ]),
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    id: baseProduct.variants[0].id,
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                    product_id: expect.stringMatching(/^prod_*/),
                    prices: expect.arrayContaining([
                      expect.objectContaining({
                        id: baseProduct.variants[0].prices[0].id,
                        variant_id: expect.stringMatching(/^variant_*/),
                        created_at: expect.any(String),
                        updated_at: expect.any(String),
                      }),
                    ]),
                    options: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.stringMatching(/^optval_*/),
                        value: "large",
                      }),
                    ]),
                  }),
                ]),
                tags: expect.arrayContaining([
                  expect.objectContaining({
                    id: expect.stringMatching(/^ptag_*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                  }),
                ]),
                type: expect.objectContaining({
                  id: expect.stringMatching(/^ptyp_*/),
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                collection: expect.objectContaining({
                  id: expect.stringMatching(/^pcol_*/),
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                // // profile_id: expect.stringMatching(/^sp_*/),
                created_at: expect.any(String),
                updated_at: expect.any(String),
              }),
              expect.objectContaining({
                id: proposedProduct.id,
                created_at: expect.any(String),
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    id: proposedProduct.variants[0].id,
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                    product_id: expect.stringMatching(/^prod_*/),
                    options: expect.arrayContaining([
                      expect.objectContaining({
                        id: expect.stringMatching(/^optval_*/),
                        value: "green",
                      }),
                    ]),
                  }),
                ]),
                tags: expect.arrayContaining([
                  expect.objectContaining({
                    id: expect.stringMatching(/^ptag*/),
                    created_at: expect.any(String),
                    updated_at: expect.any(String),
                  }),
                ]),
                type: expect.objectContaining({
                  id: expect.stringMatching(/^ptyp-*/),
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                collection: null,
                // profile_id: expect.stringMatching(/^sp_*/),
                updated_at: expect.any(String),
              }),
              expect.objectContaining({
                id: publishedProduct.id,
                // profile_id: expect.stringMatching(/^sp_*/),
                created_at: expect.any(String),
                type: expect.any(Object),
                collection: expect.any(Object),
                options: expect.any(Array),
                tags: expect.any(Array),
                variants: expect.any(Array),
                updated_at: expect.any(String),
              }),
            ])
          )
        })

        it("should return products filtered by price_list_id", async () => {
          const priceList = (
            await api.post(
              "/admin/price-lists",
              getPricelistFixture({
                title: "Test price list",
                prices: [
                  {
                    amount: 5000,
                    currency_code: "usd",
                    variant_id: baseProduct.variants[0].id,
                  },
                ],
              }),
              adminHeaders
            )
          ).data.price_list

          const res = await api.get(
            `/admin/products?price_list_id[]=${priceList.id}`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.count).toEqual(1)
          expect(res.data.products).toEqual([
            expect.objectContaining({
              id: baseProduct.id,
            }),
          ])
        })

        it("should return products filtered by sales_channel_id", async () => {
          const salesChannel = (
            await api.post(
              "/admin/sales-channels",
              {
                name: "Sales",
              },
              adminHeaders
            )
          ).data.sales_channel

          const newProduct = (
            await api.post(
              "/admin/products",
              getProductFixture({
                title: "Test saleschannel",
                sales_channels: [{ id: salesChannel.id }],
                shipping_profile_id: shippingProfile.id,
              }),
              adminHeaders
            )
          ).data.product

          const res = await api.get(
            `/admin/products?sales_channel_id[]=${salesChannel.id}`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.count).toEqual(1)
          expect(res.data.products).toEqual([
            expect.objectContaining({
              id: newProduct.id,
            }),
          ])
        })

        it("should return products filtered by external_id", async () => {
          const newProduct = (
            await api.post(
              "/admin/products",
              getProductFixture({
                title: "Test saleschannel",
                external_id: "test-external-id",
                shipping_profile_id: shippingProfile.id,
              }),
              adminHeaders
            )
          ).data.product

          const res = await api.get(
            `/admin/products?external_id[]=test-external-id`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.products.length).toEqual(1)
          expect(res.data.products).toEqual([
            expect.objectContaining({
              id: newProduct.id,
            }),
          ])
        })

        it("returns a list of products filtered by variants[sku]", async () => {
          const productWithSku = await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with SKU",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant",
                  sku: "SKU1234567890123",
                  prices: [{ currency_code: "usd", amount: 100 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with different SKU",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant 2",
                  sku: "SKU9876543210987",
                  prices: [{ currency_code: "usd", amount: 150 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          const response = await api
            .get("/admin/products?variants[sku]=SKU1234567890123", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithSku.data.product.id,
                title: "Product with SKU",
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    sku: "SKU1234567890123",
                  }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products filtered by variants[ean]", async () => {
          const productWithEan = await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with EAN",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant",
                  ean: "1234567890123",
                  prices: [{ currency_code: "usd", amount: 100 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with different EAN",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant 2",
                  ean: "9876543210987",
                  prices: [{ currency_code: "usd", amount: 150 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          const response = await api
            .get("/admin/products?variants[ean]=1234567890123", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithEan.data.product.id,
                title: "Product with EAN",
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    ean: "1234567890123",
                  }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products filtered by variants[upc]", async () => {
          const productWithUpc = await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with UPC",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant",
                  upc: "123456789012",
                  prices: [{ currency_code: "usd", amount: 200 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with different UPC",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant 2",
                  upc: "098765432109",
                  prices: [{ currency_code: "usd", amount: 250 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          const response = await api
            .get("/admin/products?variants[upc]=123456789012", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithUpc.data.product.id,
                title: "Product with UPC",
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    upc: "123456789012",
                  }),
                ]),
              }),
            ])
          )
        })

        it("returns a list of products filtered by variants[barcode]", async () => {
          const productWithBarcode = await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with Barcode",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant",
                  barcode: "1234567890",
                  prices: [{ currency_code: "usd", amount: 300 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          await api.post(
            "/admin/products",
            getProductFixture({
              title: "Product with different Barcode",
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Test variant 2",
                  barcode: "0987654321",
                  prices: [{ currency_code: "usd", amount: 350 }],
                  options: {
                    size: "large",
                    color: "green",
                  },
                },
              ],
            }),
            adminHeaders
          )

          const response = await api
            .get("/admin/products?variants[barcode]=1234567890", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(1)
          expect(response.data.products).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: productWithBarcode.data.product.id,
                title: "Product with Barcode",
                variants: expect.arrayContaining([
                  expect.objectContaining({
                    barcode: "1234567890",
                  }),
                ]),
              }),
            ])
          )
        })

        it("returns empty list when filtering by non-existent variants[ean]", async () => {
          const response = await api
            .get("/admin/products?variants[ean]=5555555555555", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(0)
        })

        it("returns empty list when filtering by non-existent variants[upc]", async () => {
          const response = await api
            .get("/admin/products?variants[upc]=555555555555", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(0)
        })

        it("returns empty list when filtering by non-existent variants[barcode]", async () => {
          const response = await api
            .get("/admin/products?variants[barcode]=5555555555", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.products).toHaveLength(0)
        })
      })

      describe("GET /admin/products/:id", () => {
        it("should get a product with default relations", async () => {
          const res = await api
            .get(`/admin/products/${baseProduct.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const keysInResponse = Object.keys(res.data.product)

          expect(res.status).toEqual(200)
          expect(res.data.product.id).toEqual(baseProduct.id)
          expect(keysInResponse).toEqual(
            expect.arrayContaining([
              "id",
              "created_at",
              "updated_at",
              "deleted_at",
              "title",
              "subtitle",
              "description",
              "handle",
              "is_giftcard",
              "status",
              "thumbnail",
              "weight",
              "length",
              "height",
              "width",
              "hs_code",
              "origin_country",
              "mid_code",
              "material",
              "collection_id",
              "type_id",
              "discountable",
              "external_id",
              "metadata",
              // "categories",
              "collection",
              "images",
              "options",
              // "profiles",
              // "profile",
              // "profile_id",
              // "sales_channels",
              "tags",
              "type",
              "variants",
            ])
          )

          const variants = res.data.product.variants
          const hasPrices = variants.some((variant) => !!variant.prices)

          expect(hasPrices).toBe(true)
        })

        it("should get a product with images ordered by rank", async () => {
          const res = await api.get(
            `/admin/products/${baseProduct.id}`,
            adminHeaders
          )

          expect(res.data.product.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ url: "image-one", rank: 0 }),
              expect.objectContaining({ url: "image-two", rank: 1 }),
            ])
          )
        })

        it("should get a product with prices", async () => {
          const res = await api
            .get(
              `/admin/products/${baseProduct.id}?fields=*variants,*variants.prices`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          const { id, variants } = res.data.product

          expect(id).toEqual(baseProduct.id)
          expect(variants[0].prices).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                amount: 100,
                currency_code: "usd",
              }),
            ])
          )
        })

        it("should get a product only with variants expanded", async () => {
          const res = await api
            .get(
              `/admin/products/${baseProduct.id}?fields=title,*variants`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          const { id, variants } = res.data.product

          expect(id).toEqual(baseProduct.id)
          expect(variants[0]).toEqual(
            expect.objectContaining({
              title: "Test variant",
            })
          )
          // prices is one of many properties that should not be expanded
          expect(variants[0].prices).toBeUndefined()
        })
      })

      describe("GET /admin/products/:id/variants", () => {
        it("should get product variants with inventory quantity computed", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "loc" },
              adminHeaders
            )
          ).data.stock_location

          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-1" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem2 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-2" },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/inventory-items/${inventoryItem1.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 8,
            },
            adminHeaders
          )

          await api.post(
            `/admin/inventory-items/${inventoryItem2.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 4,
            },
            adminHeaders
          )

          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "x" },
                manage_inventory: true,
                inventory_items: [
                  {
                    inventory_item_id: inventoryItem1.id,
                    required_quantity: 4,
                  },
                  {
                    inventory_item_id: inventoryItem2.id,
                    required_quantity: 2,
                  },
                ],
              },
            ],
          }

          const product = (
            await api.post(`/admin/products`, payload, adminHeaders)
          ).data.product

          const variants = (
            await api.get(
              `/admin/products/${product.id}/variants?fields=+inventory_quantity`,
              adminHeaders
            )
          ).data.variants

          expect(variants).toEqual([
            expect.objectContaining({
              inventory_quantity: 2,
            }),
          ])
        })

        it("should get product variants filtered by sku", async () => {
          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "x" },
                sku: "sku-123",
              },
              {
                title: "Custom inventory 2",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "l" },
                sku: "sku-456",
              },
            ],
          }

          const product = (
            await api.post(`/admin/products`, payload, adminHeaders)
          ).data.product

          const variants = (
            await api.get(
              `/admin/products/${product.id}/variants?sku=sku-123`,
              adminHeaders
            )
          ).data.variants

          expect(variants).toEqual([
            expect.objectContaining({
              title: "Custom inventory 1",
              product_id: product.id,
            }),
          ])
        })

        it("should get product variants filtered by manage_inventory", async () => {
          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
                options: { size: "x" },
                inventory_items: [],
              },
              {
                title: "Custom inventory 2",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "l" },
                manage_inventory: false,
              },
            ],
          }

          const product = (
            await api.post(`/admin/products`, payload, adminHeaders)
          ).data.product

          let variants = (
            await api.get(
              `/admin/products/${product.id}/variants?manage_inventory=true`,
              adminHeaders
            )
          ).data.variants

          expect(variants).toEqual([
            expect.objectContaining({
              title: "Custom inventory 1",
              product_id: product.id,
            }),
          ])

          variants = (
            await api.get(
              `/admin/products/${product.id}/variants?manage_inventory=false`,
              adminHeaders
            )
          ).data.variants

          expect(variants).toEqual([
            expect.objectContaining({
              title: "Custom inventory 2",
              product_id: product.id,
            }),
          ])
        })
      })

      describe("POST /admin/products", () => {
        it("creates a product", async () => {
          const response = await api
            .post(
              "/admin/products",
              getProductFixture({
                title: "Test create",
                collection_id: baseCollection.id,
                type_id: baseType.id,
                tags: [{ id: baseTag1.id }, { id: baseTag2.id }],
                shipping_profile_id: shippingProfile.id,
              }),

              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          const priceIdSelector = /^price_*/

          expect(response.status).toEqual(200)
          expect(response.data.product).toEqual(
            expect.objectContaining({
              id: expect.stringMatching(/^prod_*/),
              title: "Test create",
              discountable: true,
              is_giftcard: false,
              handle: "test-create",
              status: "draft",
              created_at: expect.any(String),
              updated_at: expect.any(String),
              // profile_id: expect.stringMatching(/^sp_*/),
              images: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.any(String),
                  url: "test-image.png",
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                expect.objectContaining({
                  id: expect.any(String),
                  url: "test-image-2.png",
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
              ]),
              thumbnail: "test-image.png",
              tags: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.any(String),
                  value: "123",
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                expect.objectContaining({
                  id: expect.any(String),
                  value: "456",
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
              ]),
              type: expect.objectContaining({
                value: baseType.value,
                created_at: expect.any(String),
                updated_at: expect.any(String),
              }),
              collection: expect.objectContaining({
                id: baseCollection.id,
                title: baseCollection.title,
                created_at: expect.any(String),
                updated_at: expect.any(String),
              }),
              options: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.stringMatching(/^opt_*/),
                  title: "size",
                  values: expect.arrayContaining([
                    expect.objectContaining({ value: "large" }),
                  ]),
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
                expect.objectContaining({
                  id: expect.stringMatching(/^opt_*/),
                  title: "color",
                  values: expect.arrayContaining([
                    expect.objectContaining({ value: "green" }),
                  ]),
                  created_at: expect.any(String),
                  updated_at: expect.any(String),
                }),
              ]),
              variants: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.stringMatching(/^variant_*/),
                  product_id: expect.stringMatching(/^prod_*/),
                  updated_at: expect.any(String),
                  created_at: expect.any(String),
                  title: "Test variant",
                  prices: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.stringMatching(priceIdSelector),
                      currency_code: "usd",
                      amount: 100,
                      created_at: expect.any(String),
                      updated_at: expect.any(String),
                      variant_id: expect.stringMatching(/^variant_*/),
                    }),
                    expect.objectContaining({
                      id: expect.stringMatching(priceIdSelector),
                      currency_code: "eur",
                      amount: 45,
                      created_at: expect.any(String),
                      updated_at: expect.any(String),
                      variant_id: expect.stringMatching(/^variant_*/),
                    }),
                    expect.objectContaining({
                      id: expect.stringMatching(priceIdSelector),
                      currency_code: "dkk",
                      amount: 30,
                      created_at: expect.any(String),
                      updated_at: expect.any(String),
                      variant_id: expect.stringMatching(/^variant_*/),
                    }),
                  ]),
                  options: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.stringMatching(/^optval_*/),
                      value: "large",
                    }),
                    expect.objectContaining({
                      id: expect.stringMatching(/^optval_*/),
                      value: "green",
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("creates a product variant with price rules", async () => {
          const response = await api.post(
            "/admin/products",
            {
              title: "Test create",
              options: [{ title: "size", values: ["x", "l"] }],
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "Price with rules",
                  options: { size: "l" },
                  prices: [
                    {
                      currency_code: "usd",
                      amount: 100,
                      rules: { region_id: "eur" },
                    },
                  ],
                },
              ],
            },
            adminHeaders
          )

          const priceIdSelector = /^price_*/

          expect(response.status).toEqual(200)
          expect(response.data.product).toEqual(
            expect.objectContaining({
              id: expect.stringMatching(/^prod_*/),
              variants: expect.arrayContaining([
                expect.objectContaining({
                  id: expect.stringMatching(/^variant_*/),
                  title: "Price with rules",
                  prices: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.stringMatching(priceIdSelector),
                      currency_code: "usd",
                      amount: 100,
                      created_at: expect.any(String),
                      updated_at: expect.any(String),
                      variant_id: expect.stringMatching(/^variant_*/),
                      rules: { region_id: "eur" },
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("creates a product that is not discountable", async () => {
          const payload = {
            title: "Test",
            discountable: false,
            description: "test-product-description",
            images: [{ url: "test-image.png" }, { url: "test-image-2.png" }],
            collection_id: baseCollection.id,
            tags: [{ id: baseTag1.id }, { id: baseTag2.id }],
            options: [{ title: "size", values: ["large"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "large" },
              },
            ],
          }

          const response = await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.product).toEqual(
            expect.objectContaining({
              discountable: false,
            })
          )
        })

        it.skip("Sets variant ranks when creating a product", async () => {
          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            description: "test-product-description 1",
            images: [{ url: "test-image.png" }, { url: "test-image-2.png" }],
            collection_id: baseCollection.id,
            tags: [{ id: baseTag1.id }, { id: baseTag2.id }],
            options: [{ title: "size", values: ["l", "x"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "x" },
              },
              {
                title: "Test variant 2",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "l" },
              },
            ],
          }

          const creationResponse = await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(creationResponse.status).toEqual(200)

          const productId = creationResponse.data.product.id

          const response = await api
            .get(`/admin/products/${productId}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.data.product).toEqual(
            expect.objectContaining({
              title: "Test product - 1",
              variants: [
                expect.objectContaining({
                  title: "Test variant 1",
                }),
                expect.objectContaining({
                  title: "Test variant 2",
                }),
              ],
            })
          )
        })

        it("creates a giftcard", async () => {
          const payload = {
            title: "Test Giftcard",
            is_giftcard: true,
            description: "test-giftcard-description",
            options: [{ title: "size", values: ["large"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "large" },
              },
            ],
          }

          const response = await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data.product).toEqual(
            expect.objectContaining({
              title: "Test Giftcard",
              discountable: false,
            })
          )
        })

        it("updates products with shipping profiles", async () => {
          const shippingProfile2 = (
            await api.post(
              `/admin/shipping-profiles`,
              { name: "heavy", type: "heavy" },
              adminHeaders
            )
          ).data.shipping_profile

          let fetchProduct = await api.get(
            `/admin/products/${baseProduct.id}?fields=+shipping_profile.id`,
            adminHeaders
          )

          let payload: Record<string, any> = {
            shipping_profile_id: shippingProfile2.id,
          }

          let response = await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          fetchProduct = await api.get(
            `/admin/products/${baseProduct.id}?fields=+shipping_profile.id`,
            adminHeaders
          )

          expect(fetchProduct.data.product.shipping_profile.id).toEqual(
            shippingProfile2.id
          )

          payload = {
            subtitle: "new subtitle",
          }

          response = await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          fetchProduct = await api.get(
            `/admin/products/${baseProduct.id}?fields=+shipping_profile.id`,
            adminHeaders
          )

          expect(fetchProduct.data.product.shipping_profile.id).toEqual(
            shippingProfile2.id
          )
        })

        it("updates products relations and attributes", async () => {
          const shortsCategory = (
            await api.post(
              "/admin/product-categories",
              { name: "Shorts", is_internal: false, is_active: true },
              adminHeaders
            )
          ).data.product_category

          const pantsCategory = (
            await api.post(
              "/admin/product-categories",
              { name: "Pants", is_internal: false, is_active: true },
              adminHeaders
            )
          ).data.product_category

          const payload = {
            title: "Test an update",
            weight: 100,
            length: 100,
            width: 100,
            height: 100,
            options: [{ title: "size", values: ["large", "small"] }],
            variants: [
              {
                options: { size: "large" },
                title: "New variant",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 200,
                  },
                ],
              },
            ],
          }

          const createdProduct = (
            await api.post("/admin/products", payload, adminHeaders)
          ).data.product

          let updatedProduct = (
            await api.post(
              `/admin/products/${createdProduct.id}`,
              { weight: 20, length: null },
              adminHeaders
            )
          ).data.product

          expect(updatedProduct).toEqual(
            expect.objectContaining({
              weight: 20,
              length: null,
              width: 100,
              height: 100,
            })
          )

          updatedProduct = (
            await api.post(
              `/admin/products/${createdProduct.id}?fields=+categories.id`,
              { categories: [{ id: pantsCategory.id }] },
              adminHeaders
            )
          ).data.product

          expect(updatedProduct).toEqual(
            expect.objectContaining({
              weight: 20,
              length: null,
              width: 100,
              height: 100,
              categories: expect.arrayContaining([
                expect.objectContaining({
                  id: pantsCategory.id,
                }),
              ]),
            })
          )

          updatedProduct = (
            await api.post(
              `/admin/products/${createdProduct.id}?fields=+categories.id`,
              { weight: null, length: 20, width: 50 },
              adminHeaders
            )
          ).data.product

          expect(updatedProduct).toEqual(
            expect.objectContaining({
              weight: null,
              length: 20,
              width: 50,
              height: 100,
              categories: expect.arrayContaining([
                expect.objectContaining({
                  id: pantsCategory.id,
                }),
              ]),
            })
          )
        })

        it("updates a product (update prices, tags, update status, delete collection, delete type, replaces images)", async () => {
          const payload = {
            collection_id: null,
            title: "Test an update",
            variants: [
              {
                id: baseProduct.variants[0].id,
                title: "New variant",
                barcode: "test-barcode",
                ean: "test-ean",
                upc: "test-upc",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 200,
                  },
                  {
                    currency_code: "eur",
                    amount: 65,
                  },
                  {
                    currency_code: "dkk",
                    amount: 50,
                  },
                ],
              },
            ],
            tags: [{ id: baseTag1.id }],
            images: [{ url: "test-image-2.png" }],
            status: "published",
          }

          const response = await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data.product).toEqual(
            expect.objectContaining({
              id: baseProduct.id,
              title: "Test an update",
              created_at: expect.any(String),
              description: "test-product-description",
              discountable: true,
              // TODO: Do an update on the name, see if the handle is constant
              handle: "base-product",
              images: expect.arrayContaining([
                expect.objectContaining({
                  created_at: expect.any(String),
                  id: expect.stringMatching(/^img_*/),
                  updated_at: expect.any(String),
                  url: "test-image-2.png",
                }),
              ]),
              is_giftcard: false,
              options: expect.arrayContaining([
                expect.objectContaining({
                  created_at: expect.any(String),
                  id: expect.stringMatching(/^opt_*/),
                  title: "size",
                  values: expect.arrayContaining([
                    expect.objectContaining({ value: "large" }),
                  ]),
                  updated_at: expect.any(String),
                }),
              ]),
              // // profile_id: expect.stringMatching(/^sp_*/),
              status: "published",
              tags: expect.arrayContaining([
                expect.objectContaining({
                  created_at: expect.any(String),
                  // TODO: Check how v1 tags update worked. Is it a full replacement, or something else? Why do we expect tag1 here?
                  // id: "tag1",
                  updated_at: expect.any(String),
                  value: "123",
                }),
              ]),
              // TODO: Decide how to handle the thumbnail on update
              // thumbnail: "test-image-2.png",
              type: expect.objectContaining({
                id: baseType.id,
                created_at: expect.any(String),
                updated_at: expect.any(String),
                value: baseType.value,
              }),
              type_id: baseType.id,
              updated_at: expect.any(String),
              variants: expect.arrayContaining([
                expect.objectContaining({
                  allow_backorder: false,
                  barcode: "test-barcode",
                  ean: "test-ean",
                  upc: "test-upc",
                  created_at: expect.any(String),
                  id: baseProduct.variants[0].id,
                  manage_inventory: true,
                  options: expect.arrayContaining([
                    expect.objectContaining({
                      id: expect.stringMatching(/^optval_*/),
                      value: "large",
                    }),
                  ]),
                  origin_country: null,
                  prices: expect.arrayContaining([
                    expect.objectContaining({
                      amount: 200,
                      created_at: expect.any(String),
                      currency_code: "usd",
                    }),
                    expect.objectContaining({
                      amount: 65,
                      created_at: expect.any(String),
                      currency_code: "eur",
                    }),
                    expect.objectContaining({
                      amount: 50,
                      created_at: expect.any(String),
                      currency_code: "dkk",
                    }),
                  ]),
                  product_id: baseProduct.id,
                  title: "New variant",
                  updated_at: expect.any(String),
                }),
              ]),
            })
          )
        })

        it("updates product variants (update price on existing variant, create new variant)", async () => {
          const payload = {
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                id: baseProduct.variants[0].id,
                prices: [
                  {
                    currency_code: "usd",
                    amount: 200,
                  },
                  {
                    currency_code: "dkk",
                    amount: 50,
                  },
                ],
              },
              {
                title: "New variant",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 150,
                  },
                  {
                    currency_code: "dkk",
                    amount: 20,
                  },
                ],
              },
            ],
          }

          const response = await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data.product).toEqual(
            expect.objectContaining({
              id: baseProduct.id,
              variants: expect.arrayContaining([
                expect.objectContaining({
                  id: baseProduct.variants[0].id,
                  prices: expect.arrayContaining([
                    expect.objectContaining({
                      amount: 200,
                      created_at: expect.any(String),
                      currency_code: "usd",
                    }),
                    expect.objectContaining({
                      amount: 50,
                      created_at: expect.any(String),
                      currency_code: "dkk",
                    }),
                  ]),
                  product_id: baseProduct.id,
                }),
                expect.objectContaining({
                  id: expect.any(String),
                  title: "New variant",
                  prices: expect.arrayContaining([
                    expect.objectContaining({
                      amount: 150,
                      created_at: expect.any(String),
                      currency_code: "usd",
                    }),
                    expect.objectContaining({
                      amount: 20,
                      created_at: expect.any(String),
                      currency_code: "dkk",
                    }),
                  ]),
                  product_id: baseProduct.id,
                }),
              ]),
            })
          )
        })

        it("updates product (removes images when empty array included)", async () => {
          const payload = {
            images: [],
          }

          const response = await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.product.images.length).toEqual(0)
        })

        describe("when the updated images affect thumbnails", () => {
          const urls = {
            first: "https://test.com/first.png",
            second: "https://test.com/second.png",
            third: "https://test.com/third.png",
          }

          const createProductWithThumbnails = async (title: string) => {
            const { product } = (
              await api.post(
                "/admin/products",
                {
                  title,
                  shipping_profile_id: shippingProfile.id,
                  thumbnail: urls.first,
                  images: Object.values(urls).map((url) => ({ url })),
                  options: [{ title: "size", values: ["large", "small"] }],
                  variants: [
                    {
                      title: "first image",
                      options: { size: "large" },
                      prices: [{ currency_code: "usd", amount: 100 }],
                    },
                    {
                      title: "second image",
                      options: { size: "small" },
                      prices: [{ currency_code: "usd", amount: 200 }],
                    },
                  ],
                },
                adminHeaders
              )
            ).data

            for (const variant of product.variants) {
              await api.post(
                `/admin/products/${product.id}/variants/${variant.id}`,
                {
                  thumbnail:
                    variant.title === "first image" ? urls.first : urls.second,
                },
                adminHeaders
              )
            }

            return product
          }

          const retrieveThumbnails = async (productId: string) => {
            const { thumbnail, variants } = (
              await api.get(
                `/admin/products/${productId}?fields=thumbnail,variants.title,variants.thumbnail,*variants.prices`,
                adminHeaders
              )
            ).data.product

            // Updating only images must never drop the variants' prices
            variants.forEach((v) => expect(v.prices).toHaveLength(1))

            return {
              product: thumbnail,
              variants: Object.fromEntries(
                variants.map((v) => [v.title, v.thumbnail])
              ),
            }
          }

          const initialThumbnails = {
            product: urls.first,
            variants: {
              "first image": urls.first,
              "second image": urls.second,
            },
          }

          const clearedThumbnails = {
            product: null,
            variants: { "first image": null, "second image": urls.second },
          }

          let product

          beforeEach(async () => {
            product = await createProductWithThumbnails("thumbnails product")
          })

          it("clears the product and variant thumbnails of a removed image", async () => {
            const response = await api.post(
              `/admin/products/${product.id}`,
              { images: [{ url: urls.second }, { url: urls.third }] },
              adminHeaders
            )

            expect(response.data.product.thumbnail).toBeNull()
            expect(await retrieveThumbnails(product.id)).toEqual(
              clearedThumbnails
            )
          })

          it("clears the thumbnails when all images are removed", async () => {
            await api.post(
              `/admin/products/${product.id}`,
              { images: [] },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual({
              product: null,
              variants: { "first image": null, "second image": null },
            })
          })

          it("keeps thumbnails set explicitly in the same update", async () => {
            const [firstVariant, secondVariant] = [
              "first image",
              "second image",
            ].map((title) => product.variants.find((v) => v.title === title))

            await api.post(
              `/admin/products/${product.id}`,
              {
                thumbnail: urls.first,
                images: [{ url: urls.third }],
                variants: [
                  { id: firstVariant.id, thumbnail: urls.first },
                  { id: secondVariant.id },
                ],
              },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual({
              product: urls.first,
              variants: { "first image": urls.first, "second image": null },
            })
          })

          it("removes an image along with the variant using it as thumbnail", async () => {
            const secondVariant = product.variants.find(
              (v) => v.title === "second image"
            )

            await api.post(
              `/admin/products/${product.id}`,
              {
                images: [{ url: urls.second }],
                variants: [{ id: secondVariant.id }],
              },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual({
              product: null,
              variants: { "second image": urls.second },
            })
          })

          it("keeps the thumbnails when the removed image is not a thumbnail", async () => {
            await api.post(
              `/admin/products/${product.id}`,
              { images: [{ url: urls.second }, { url: urls.first }] },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual(
              initialThumbnails
            )
          })

          it("keeps the thumbnails when the update has no images", async () => {
            await api.post(
              `/admin/products/${product.id}`,
              { title: "renamed product" },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual(
              initialThumbnails
            )
          })

          it("clears thumbnails only on the products losing theirs when updating by a selector", async () => {
            const customThumbnail = "https://test.com/custom.png"
            const other = await createProductWithThumbnails("other")
            await api.post(
              `/admin/products/${other.id}`,
              { thumbnail: customThumbnail },
              adminHeaders
            )

            const { result } = await updateProductsWorkflow(getContainer()).run(
              {
                input: {
                  selector: { id: [product.id, other.id] },
                  update: { images: [{ url: urls.second }] },
                },
              }
            )

            expect(
              Object.fromEntries(result.map((p) => [p.id, p.thumbnail]))
            ).toEqual({ [product.id]: null, [other.id]: customThumbnail })
            expect(await retrieveThumbnails(product.id)).toEqual(
              clearedThumbnails
            )
            expect(await retrieveThumbnails(other.id)).toEqual({
              ...clearedThumbnails,
              product: customThumbnail,
            })
          })

          it("clears thumbnails per product in a batch update", async () => {
            const untouched = await createProductWithThumbnails("untouched")
            const withVariants = await createProductWithThumbnails("variants")

            await api.post(
              "/admin/products/batch",
              {
                update: [
                  { id: product.id, images: [{ url: urls.second }] },
                  { id: untouched.id, title: "untouched renamed" },
                  {
                    id: withVariants.id,
                    variants: withVariants.variants.map(({ id }) => ({ id })),
                  },
                ],
              },
              adminHeaders
            )

            expect(await retrieveThumbnails(product.id)).toEqual(
              clearedThumbnails
            )
            expect(await retrieveThumbnails(untouched.id)).toEqual(
              initialThumbnails
            )
            expect(await retrieveThumbnails(withVariants.id)).toEqual(
              initialThumbnails
            )
          })
        })

        describe("when images use assets", () => {
          const externalUrl = "https://test.com/external.png"
          let asset

          const createProductWithImages = async (images: { url: string }[]) =>
            (
              await api.post(
                "/admin/products",
                {
                  title: "Product with assets",
                  shipping_profile_id: shippingProfile.id,
                  options: [{ title: "size", values: ["large"] }],
                  images,
                },
                adminHeaders
              )
            ).data.product

          const updateImages = async (
            productId: string,
            images: { id?: string; url: string }[]
          ) =>
            (
              await api.post(
                `/admin/products/${productId}`,
                { images },
                adminHeaders
              )
            ).data.product

          beforeEach(async () => {
            asset = await createAsset()
          })

          it("references the asset whose URL an image is created with", async () => {
            const product = await createProductWithImages([
              { url: asset.url },
              { url: externalUrl },
            ])

            expect(product.thumbnail).toEqual(asset.url)
            expect(await retrieveImageAssets(product.id)).toEqual([
              { url: asset.url, asset_id: asset.id },
              { url: externalUrl, asset_id: undefined },
            ])
            expect(await retrieveReferences(asset.id)).toEqual([
              {
                id: expect.stringMatching(/^assetref_/),
                asset_id: asset.id,
                reference: "product_image",
                reference_id: product.images[0].id,
                created_at: expect.any(String),
              },
            ])

            const response = await api.get(
              `/admin/products/${product.id}?fields=*images.asset`,
              adminHeaders
            )
            expect(
              response.data.product.images.map((image) => image.asset)
            ).toEqual([
              expect.objectContaining({ id: asset.id, url: asset.url }),
              undefined,
            ])
          })

          it("references the assets of updated images", async () => {
            const otherAsset = await createAsset()
            const product = await createProductWithImages([
              { url: externalUrl },
            ])

            await updateImages(product.id, [
              { id: product.images[0].id, url: asset.url },
              { url: otherAsset.url },
            ])

            expect(await retrieveImageAssets(product.id)).toEqual([
              { url: asset.url, asset_id: asset.id },
              { url: otherAsset.url, asset_id: otherAsset.id },
            ])
          })

          it("deletes the reference of a removed image and keeps the asset", async () => {
            const product = await createProductWithImages([{ url: asset.url }])

            await updateImages(product.id, [])

            expect(await retrieveReferences(asset.id)).toEqual([])
            const { data } = await api.get(
              `/admin/assets/${asset.id}`,
              adminHeaders
            )
            expect(data.asset.id).toEqual(asset.id)
          })

          it("updates the reference when the URL of an image changes", async () => {
            const otherAsset = await createAsset()
            const product = await createProductWithImages([{ url: asset.url }])
            const imageId = product.images[0].id

            await updateImages(product.id, [
              { id: imageId, url: otherAsset.url },
            ])

            expect(await retrieveReferences(asset.id)).toEqual([])
            expect(await retrieveReferences(otherAsset.id)).toEqual([
              expect.objectContaining({ reference_id: imageId }),
            ])

            await updateImages(product.id, [{ id: imageId, url: externalUrl }])

            expect(await retrieveReferences(otherAsset.id)).toEqual([])
          })

          it("restores the previous reference if creating the new one fails", async () => {
            const otherAsset = await createAsset()
            const product = await createProductWithImages([{ url: asset.url }])
            const referencesBefore = await retrieveReferences(asset.id)
            const createSpy = jest
              .spyOn(
                getContainer().resolve(Modules.FILE),
                "createAssetReferences"
              )
              .mockRejectedValueOnce(new Error("Creation failed"))

            const error = await updateImages(product.id, [
              { id: product.images[0].id, url: otherAsset.url },
            ]).catch((e) => e)
            const createCalls = createSpy.mock.calls.length
            createSpy.mockRestore()

            expect(error.response.status).toEqual(500)
            // The failed creation, and the one that rolls back the deleted reference.
            expect(createCalls).toEqual(2)
            expect(await retrieveReferences(asset.id)).toEqual(
              referencesBefore.map((reference) => ({
                ...reference,
                created_at: expect.any(String),
              }))
            )
            expect(await retrieveReferences(otherAsset.id)).toEqual([])
            expect(await retrieveImageAssets(product.id)).toEqual([
              { url: asset.url, asset_id: asset.id },
            ])
          })

          it("doesn't query or change references when the images stay the same", async () => {
            const product = await createProductWithImages([
              { url: asset.url },
              { url: externalUrl },
            ])
            const referencesBefore = await retrieveReferences(asset.id)
            const fileModule = getContainer().resolve(Modules.FILE)
            const spies = [
              jest.spyOn(fileModule, "listAssets"),
              jest.spyOn(fileModule, "listAssetReferences"),
              jest.spyOn(fileModule, "createAssetReferences"),
              jest.spyOn(fileModule, "deleteAssetReferences"),
            ]

            await updateImages(
              product.id,
              product.images.map(({ id, url }) => ({ id, url }))
            )
            const calls = spies.map((spy) => spy.mock.calls.length)
            spies.forEach((spy) => spy.mockRestore())

            expect(calls).toEqual([0, 0, 0, 0])
            expect(await retrieveReferences(asset.id)).toEqual(referencesBefore)
          })

          it("references the assets of products that aren't selected by ID", async () => {
            const otherAsset = await createAsset()
            const product = await createProductWithImages([{ url: asset.url }])

            await updateProductsWorkflow(getContainer()).run({
              input: {
                selector: { handle: product.handle },
                update: { images: [{ url: otherAsset.url }] },
              },
            })

            expect(await retrieveReferences(asset.id)).toEqual([])
            expect(await retrieveImageAssets(product.id)).toEqual([
              { url: otherAsset.url, asset_id: otherAsset.id },
            ])
          })

          it("doesn't query assets or references when no images are involved", async () => {
            const fileModule = getContainer().resolve(Modules.FILE)
            const spies = [
              jest.spyOn(fileModule, "listAssets"),
              jest.spyOn(fileModule, "listAssetReferences"),
            ]

            const product = await createProductWithImages([])
            await api.post(
              `/admin/products/${product.id}`,
              { title: "Renamed" },
              adminHeaders
            )
            await api.delete(`/admin/products/${product.id}`, adminHeaders)
            const calls = spies.map((spy) => spy.mock.calls.length)
            spies.forEach((spy) => spy.mockRestore())

            expect(calls).toEqual([0, 0])
          })

          it("keeps referencing assets when images are sent again by URL without IDs", async () => {
            const product = await createProductWithImages([
              { url: asset.url },
              { url: externalUrl },
            ])

            const updated = await updateImages(product.id, [
              { url: asset.url },
              { url: externalUrl },
            ])

            expect(await retrieveReferences(asset.id)).toEqual([
              expect.objectContaining({ reference_id: updated.images[0].id }),
            ])
          })

          it("keeps the reference when the update has no images", async () => {
            const product = await createProductWithImages([{ url: asset.url }])

            await api.post(
              `/admin/products/${product.id}`,
              { title: "Renamed" },
              adminHeaders
            )

            expect(await retrieveReferences(asset.id)).toHaveLength(1)
          })

          it("creates a reference for each image that uses the same asset", async () => {
            const product = await createProductWithImages([
              { url: asset.url },
              { url: asset.url },
            ])

            const references = await retrieveReferences(asset.id)
            expect(references.map((r) => r.reference_id).sort()).toEqual(
              product.images.map((image) => image.id).sort()
            )

            await updateImages(product.id, [
              { id: product.images[0].id, url: asset.url },
            ])

            expect(await retrieveReferences(asset.id)).toEqual([
              expect.objectContaining({ reference_id: product.images[0].id }),
            ])
          })

          it("references assets in a batch request", async () => {
            const product = await createProductWithImages([
              { url: externalUrl },
            ])

            const { data } = await api.post(
              "/admin/products/batch",
              {
                create: [
                  {
                    title: "Batch product",
                    shipping_profile_id: shippingProfile.id,
                    options: [{ title: "size", values: ["large"] }],
                    images: [{ url: asset.url }],
                  },
                ],
                update: [{ id: product.id, images: [{ url: asset.url }] }],
              },
              adminHeaders
            )

            const references = await retrieveReferences(asset.id)
            expect(references.map((r) => r.reference_id).sort()).toEqual(
              [
                data.created[0].images[0].id,
                data.updated[0].images[0].id,
              ].sort()
            )
          })

          describe("when the product is deleted", () => {
            let rejectDeletion = false

            // Hook handlers can't be deregistered, so this one is gated on a flag
            deleteProductsWorkflow.hooks.productsDeleted(() => {
              if (rejectDeletion) {
                throw new MedusaError(
                  MedusaError.Types.NOT_ALLOWED,
                  "Product deletion rejected"
                )
              }
            })

            afterEach(() => {
              rejectDeletion = false
            })

            it("deletes the reference and keeps the asset", async () => {
              const product = await createProductWithImages([
                { url: asset.url },
              ])

              await api.delete(`/admin/products/${product.id}`, adminHeaders)

              expect(await retrieveReferences(asset.id)).toEqual([])
              const { data } = await api.get(
                `/admin/assets/${asset.id}`,
                adminHeaders
              )
              expect(data.asset.id).toEqual(asset.id)
            })

            it("restores the reference if the deletion fails", async () => {
              const product = await createProductWithImages([
                { url: asset.url },
              ])
              const referencesBefore = await retrieveReferences(asset.id)
              rejectDeletion = true

              const { response } = await api
                .delete(`/admin/products/${product.id}`, adminHeaders)
                .catch((e) => e)

              expect(response.data.message).toEqual("Product deletion rejected")
              expect(await retrieveReferences(asset.id)).toEqual(
                referencesBefore.map((reference) => ({
                  ...reference,
                  created_at: expect.any(String),
                }))
              )
              expect(await retrieveImageAssets(product.id)).toEqual([
                { url: asset.url, asset_id: asset.id },
              ])
            })
          })
        })

        it("updating the product without variants keeps the variants and prices intact", async () => {
          const payload = {
            title: "Test an update",
          }

          await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const updatedProduct = (
            await api.get(`/admin/products/${baseProduct.id}`, adminHeaders)
          ).data.product

          expect(updatedProduct.variants).toEqual([
            expect.objectContaining({
              id: baseProduct.variants[0].id,
              prices: expect.arrayContaining([
                expect.objectContaining({
                  currency_code: "usd",
                  amount: 100,
                }),
                expect.objectContaining({
                  currency_code: "eur",
                  amount: 45,
                }),
                expect.objectContaining({
                  currency_code: "dkk",
                  amount: 30,
                }),
              ]),
            }),
          ])
        })

        it("updating the product variants without prices keeps the prices intact", async () => {
          const payload = {
            title: "Test an update",
            variants: baseProduct.variants.map((variant) => ({
              id: variant.id,
              title: variant.id,
            })),
          }

          await api
            .post(`/admin/products/${baseProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          const updatedProduct = (
            await api.get(`/admin/products/${baseProduct.id}`, adminHeaders)
          ).data.product

          expect(updatedProduct.variants).toEqual([
            expect.objectContaining({
              id: baseProduct.variants[0].id,
              title: baseProduct.variants[0].id,
              prices: expect.arrayContaining([
                expect.objectContaining({
                  currency_code: "usd",
                  amount: 100,
                }),
                expect.objectContaining({
                  currency_code: "eur",
                  amount: 45,
                }),
                expect.objectContaining({
                  currency_code: "dkk",
                  amount: 30,
                }),
              ]),
            }),
          ])
        })

        describe("when a productsUpdated hook fails after the variant prices were updated", () => {
          let rejectUpdates = false

          // hook handlers cannot be deregistered, so the handler is registered
          // once and gated on a flag each test resets
          updateProductsWorkflow.hooks.productsUpdated(() => {
            if (rejectUpdates) {
              throw new MedusaError(
                MedusaError.Types.NOT_ALLOWED,
                "Product update rejected"
              )
            }
          })

          afterEach(() => {
            rejectUpdates = false
          })

          const retrievePrices = async (variantId: string) => {
            const { variants } = (
              await api.get(
                `/admin/products/${baseProduct.id}?fields=*variants,*variants.prices`,
                adminHeaders
              )
            ).data.product

            return variants
              .find((variant) => variant.id === variantId)
              .prices.map(({ currency_code, amount }) => ({
                currency_code,
                amount,
              }))
          }

          it("restores the previous variant prices", async () => {
            const variantId = baseProduct.variants[0].id
            const pricesBefore = await retrievePrices(variantId)
            expect(pricesBefore.length).toBeGreaterThan(1)

            rejectUpdates = true

            const error = await api
              .post(
                `/admin/products/${baseProduct.id}`,
                {
                  variants: [
                    {
                      id: variantId,
                      prices: [{ currency_code: "usd", amount: 999 }],
                    },
                  ],
                },
                adminHeaders
              )
              .catch((e) => e)

            expect(error.response.status).toEqual(400)
            expect(error.response.data.message).toEqual(
              "Product update rejected"
            )

            const pricesAfter = await retrievePrices(variantId)
            expect(pricesAfter).toHaveLength(pricesBefore.length)
            expect(pricesAfter).toEqual(expect.arrayContaining(pricesBefore))
          })

          it.each([
            [
              "a single update",
              (id, update) => [`/admin/products/${id}`, update],
            ],
            [
              "a batch update",
              (id, update) => [
                "/admin/products/batch",
                { update: [{ id, ...update }] },
              ],
            ],
          ])("restores the images and thumbnails of %s", async (_, request) => {
            const variantId = baseProduct.variants[0].id
            const thumbnail = baseProduct.images[0].url

            await api.post(
              `/admin/products/${baseProduct.id}`,
              { thumbnail },
              adminHeaders
            )
            await api.post(
              `/admin/products/${baseProduct.id}/variants/${variantId}`,
              { thumbnail },
              adminHeaders
            )

            rejectUpdates = true

            const [url, body] = request(baseProduct.id, {
              images: [{ url: "https://test.com/other.png" }],
            })
            const error = await api
              .post(url, body, adminHeaders)
              .catch((e) => e)

            expect(error.response.data.message).toEqual(
              "Product update rejected"
            )

            const { product } = (
              await api.get(
                `/admin/products/${baseProduct.id}?fields=thumbnail,images.url,variants.id,variants.thumbnail`,
                adminHeaders
              )
            ).data

            expect(product.thumbnail).toEqual(thumbnail)
            expect(product.images.map((image) => image.url)).toEqual(
              baseProduct.images.map((image) => image.url)
            )
            expect(product.variants).toEqual([
              expect.objectContaining({ id: variantId, thumbnail }),
            ])
          })

          it("restores the references of images to assets", async () => {
            const [asset, otherAsset] = [
              await createAsset(),
              await createAsset(),
            ]
            const { images } = (
              await api.post(
                `/admin/products/${baseProduct.id}`,
                { images: [{ url: asset.url }] },
                adminHeaders
              )
            ).data.product
            const referencesBefore = await retrieveReferences(asset.id)
            expect(referencesBefore).toHaveLength(1)

            for (const update of [
              [{ url: otherAsset.url }],
              [{ id: images[0].id, url: otherAsset.url }],
              [],
            ]) {
              rejectUpdates = true

              const error = await api
                .post(
                  `/admin/products/${baseProduct.id}`,
                  { images: update },
                  adminHeaders
                )
                .catch((e) => e)

              expect(error.response.data.message).toEqual(
                "Product update rejected"
              )
              expect(await retrieveReferences(asset.id)).toEqual(
                referencesBefore.map((reference) => ({
                  ...reference,
                  created_at: expect.any(String),
                }))
              )
              expect(await retrieveReferences(otherAsset.id)).toEqual([])
              expect(await retrieveImageAssets(baseProduct.id)).toEqual([
                { url: asset.url, asset_id: asset.id },
              ])
            }
          })
        })

        it("updates a product by deleting a field from metadata", async () => {
          const created = (
            await api.post(
              "/admin/products",
              getProductFixture({
                title: "Test metadata",
                shipping_profile_id: shippingProfile.id,
                metadata: {
                  "test-key": "test-value",
                  "test-key-2": "test-value-2",
                  "test-key-3": "test-value-3",
                },
              }),
              adminHeaders
            )
          ).data.product

          const payload = {
            metadata: {
              "test-key": "", // item is deleted by setting to empty string
              "test-key-2": null,
            },
          }

          const response = await api.post(
            "/admin/products/" + created.id,
            payload,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.product.metadata).toEqual({
            // "test-key" is deleted
            "test-key-2": null, // updated
            "test-key-3": "test-value-3", // preserved
          })
        })

        it("should recreate a variant with the same sku after deletion", async () => {
          const payload = {
            title: "Test sku",
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                sku: "test-sku-should-persist",
                manage_inventory: true,
                title: "Recreate variant",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 100,
                  },
                ],
              },
            ],
          }

          const created = (
            await api.post(
              "/admin/products?fields=*variants.inventory_items.inventory",
              getProductFixture(payload),
              adminHeaders
            )
          ).data.product

          const createdVariant = created.variants.find(
            (v) => v.sku === "test-sku-should-persist"
          )

          const inventoryItem = createdVariant.inventory_items[0]

          expect(created).toEqual(
            expect.objectContaining({
              variants: expect.arrayContaining([
                expect.objectContaining({
                  sku: "test-sku-should-persist",
                  inventory_items: expect.arrayContaining([
                    expect.objectContaining({
                      inventory: expect.objectContaining({
                        sku: "test-sku-should-persist",
                      }),
                    }),
                  ]),
                  title: "Recreate variant",
                }),
              ]),
            })
          )

          await api.delete(
            `/admin/products/${created.id}/variants/${createdVariant.id}`,
            adminHeaders
          )

          const recreated = (
            await api.post(
              `/admin/products/${created.id}/variants?fields=+variants.inventory_items.inventory.sku`,
              {
                sku: "test-sku-should-persist",
                manage_inventory: true,
                title: "Recreate variant",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 100,
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          expect(recreated).toEqual(
            expect.objectContaining({
              variants: expect.arrayContaining([
                expect.objectContaining({
                  sku: "test-sku-should-persist",
                  inventory_items: expect.arrayContaining([
                    expect.objectContaining({
                      inventory: expect.objectContaining({
                        sku: "test-sku-should-persist",
                      }),
                    }),
                  ]),
                  title: "Recreate variant",
                }),
              ]),
            })
          )
        })

        it("should update variant to manage_inventory false and unlink inventory items", async () => {
          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-item-1" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem2 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-item-2" },
              adminHeaders
            )
          ).data.inventory_item

          const createPayload = {
            title: "Test product with inventory",
            handle: "test-product-inventory",
            options: [{ title: "size", values: ["large"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Variant with inventory",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
                options: { size: "large" },
                inventory_items: [
                  {
                    inventory_item_id: inventoryItem1.id,
                    required_quantity: 5,
                  },
                  {
                    inventory_item_id: inventoryItem2.id,
                    required_quantity: 10,
                  },
                ],
              },
            ],
          }

          const createdProduct = (
            await api.post("/admin/products", createPayload, {
              ...adminHeaders,
              params: {
                fields:
                  "variants.inventory_items.*,variants.inventory_items.inventory.*",
              },
            })
          ).data.product

          const variantWithInventory = createdProduct.variants[0]

          expect(variantWithInventory.manage_inventory).toBe(true)
          expect(variantWithInventory.inventory_items).toHaveLength(2)
          expect(variantWithInventory.inventory_items).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                inventory_item_id: inventoryItem1.id,
                required_quantity: 5,
              }),
              expect.objectContaining({
                inventory_item_id: inventoryItem2.id,
                required_quantity: 10,
              }),
            ])
          )

          const updatePayload = {
            variants: [
              {
                id: variantWithInventory.id,
                manage_inventory: false,
              },
            ],
          }

          const updatedProduct = (
            await api.post(
              `/admin/products/${createdProduct.id}`,
              updatePayload,
              {
                ...adminHeaders,
                params: {
                  fields:
                    "variants.inventory_items.*,variants.inventory_items.inventory.*",
                },
              }
            )
          ).data.product

          const updatedVariant = updatedProduct.variants.find(
            (v) => v.id === variantWithInventory.id
          )

          expect(updatedVariant.manage_inventory).toBe(false)
          expect(updatedVariant.inventory_items).toHaveLength(0)
          expect(updatedVariant.inventory_items).toEqual([])

          const inventoryItem1Response = await api.get(
            `/admin/inventory-items/${inventoryItem1.id}`,
            adminHeaders
          )
          const inventoryItem2Response = await api.get(
            `/admin/inventory-items/${inventoryItem2.id}`,
            adminHeaders
          )

          expect(inventoryItem1Response.status).toEqual(200)
          expect(inventoryItem2Response.status).toEqual(200)
          expect(inventoryItem1Response.data.inventory_item.id).toBe(
            inventoryItem1.id
          )
          expect(inventoryItem2Response.data.inventory_item.id).toBe(
            inventoryItem2.id
          )
        })

        it("updates products sales channels", async () => {
          const salesChannel1 = (
            await api.post(
              "/admin/sales-channels",
              {
                name: "test name 1",
                description: "test description",
              },
              adminHeaders
            )
          ).data.sales_channel

          const salesChannel2 = (
            await api.post(
              "/admin/sales-channels",
              {
                name: "test name 2",
                description: "test description",
              },
              adminHeaders
            )
          ).data.sales_channel

          const newProduct = (
            await api.post(
              "/admin/products",
              getProductFixture({
                title: "Test saleschannel",
                sales_channels: [{ id: salesChannel1.id }],
                shipping_profile_id: shippingProfile.id,
              }),
              adminHeaders
            )
          ).data.product

          await api.post(
            `/admin/products/${newProduct.id}`,
            {
              title: "new name",
              sales_channels: [
                { id: salesChannel1.id },
                { id: salesChannel2.id },
              ],
            },
            adminHeaders
          )

          let res = await api.get(
            `/admin/products/${newProduct.id}?fields=*sales_channels`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.product).toEqual(
            expect.objectContaining({
              id: newProduct.id,
              title: "new name",
              sales_channels: expect.arrayContaining([
                expect.objectContaining({
                  id: salesChannel1.id,
                  name: "test name 1",
                }),
                expect.objectContaining({
                  id: salesChannel2.id,
                  name: "test name 2",
                }),
              ]),
            })
          )

          await api.post(
            `/admin/products/${newProduct.id}`,
            {
              title: "new name 2",
              sales_channels: [{ id: salesChannel2.id }], // update channels again to remove the first one
            },
            adminHeaders
          )

          res = await api.get(
            `/admin/products/${newProduct.id}?fields=*sales_channels`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.product).toEqual(
            expect.objectContaining({
              id: newProduct.id,
              title: "new name 2",
              sales_channels: expect.arrayContaining([
                expect.objectContaining({
                  id: salesChannel2.id,
                  name: "test name 2",
                }),
              ]),
            })
          )
        })

        it("updates multiple products that have the same sales channel", async () => {
          const salesChannel = (
            await api.post(
              "/admin/sales-channels",
              {
                name: "Sales",
              },
              adminHeaders
            )
          ).data.sales_channel

          await api.post(
            `/admin/products/${baseProduct.id}`,
            {
              sales_channels: [{ id: salesChannel.id }],
            },
            adminHeaders
          )
          await api.post(
            `/admin/products/${proposedProduct.id}`,
            {
              sales_channels: [{ id: salesChannel.id }],
            },
            adminHeaders
          )

          let res = await api.get(
            `/admin/products?fields=*sales_channels&sales_channel_id[]=${salesChannel.id}`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual([
            expect.objectContaining({
              id: baseProduct.id,
              sales_channels: expect.arrayContaining([
                expect.objectContaining({
                  id: salesChannel.id,
                }),
              ]),
            }),
            expect.objectContaining({
              id: proposedProduct.id,
              sales_channels: expect.arrayContaining([
                expect.objectContaining({
                  id: salesChannel.id,
                }),
              ]),
            }),
          ])

          await api.post(
            `/admin/products/${proposedProduct.id}`,
            {
              sales_channels: [],
            },
            adminHeaders
          )

          res = await api.get(
            `/admin/products?fields=*sales_channels&sales_channel_id[]=${salesChannel.id}`,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.products).toEqual([
            expect.objectContaining({
              id: baseProduct.id,
              sales_channels: expect.arrayContaining([
                expect.objectContaining({
                  id: salesChannel.id,
                }),
              ]),
            }),
          ])
        })

        it("fails to update product with invalid status", async () => {
          const payload = {
            status: null,
          }

          try {
            await api.post(
              `/admin/products/${baseProduct}`,
              payload,
              adminHeaders
            )
          } catch (e) {
            expect(e.response.status).toEqual(400)
            expect(e.response.data.type).toEqual("invalid_data")
          }
        })

        // TODO: Apply variant ranking correctly
        it.skip("updates a product (variant ordering)", async () => {
          const plainProduct = (
            await api.post(
              "/admin/products",
              {
                title: "Test variant order",
                shipping_profile_id: shippingProfile.id,
              },
              adminHeaders
            )
          ).data.product

          const payload = {
            variants: [
              {
                title: "first",
              },
              {
                title: "second",
              },
              {
                title: "third",
              },
            ],
          }

          const response = await api
            .post(`/admin/products/${plainProduct.id}`, payload, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data.product).toEqual(
            expect.objectContaining({
              title: plainProduct.title,
              variants: [
                expect.objectContaining({
                  title: "first",
                }),
                expect.objectContaining({
                  title: "second",
                }),
                expect.objectContaining({
                  title: "third",
                }),
              ],
            })
          )
        })

        it("creates product with variant inventory kits", async () => {
          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-1" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem2 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-2" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem3 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-3" },
              adminHeaders
            )
          ).data.inventory_item

          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
                options: { size: "l" },
                inventory_items: [
                  {
                    inventory_item_id: inventoryItem1.id,
                    required_quantity: 4,
                  },
                ],
              },
              {
                title: "No inventory",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: false,
              },
              {
                title: "Default Inventory",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
              },
              {
                title: "Custom inventory 2",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
                inventory_items: [
                  {
                    inventory_item_id: inventoryItem2.id,
                    required_quantity: 5,
                  },
                  {
                    inventory_item_id: inventoryItem3.id,
                    required_quantity: 6,
                  },
                ],
              },
            ],
          }

          const response = await api
            .post(
              "/admin/products?fields=%2bvariants.inventory_items.inventory.*,%2bvariants.inventory_items.*",
              payload,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.product).toEqual(
            expect.objectContaining({
              title: "Test product - 1",
              variants: expect.arrayContaining([
                expect.objectContaining({
                  title: "Custom inventory 1",
                  manage_inventory: true,
                  inventory_items: [
                    expect.objectContaining({
                      required_quantity: 4,
                      inventory_item_id: inventoryItem1.id,
                    }),
                  ],
                }),
                expect.objectContaining({
                  title: "No inventory",
                  manage_inventory: false,
                  inventory_items: [],
                }),
                expect.objectContaining({
                  title: "Default Inventory",
                  manage_inventory: true,
                  inventory_items: [
                    expect.objectContaining({
                      required_quantity: 1,
                      inventory_item_id: expect.any(String),
                    }),
                  ],
                }),
                expect.objectContaining({
                  title: "Custom inventory 2",
                  manage_inventory: true,
                  inventory_items: expect.arrayContaining([
                    expect.objectContaining({
                      required_quantity: 5,
                      inventory_item_id: inventoryItem2.id,
                    }),
                    expect.objectContaining({
                      required_quantity: 6,
                      inventory_item_id: inventoryItem3.id,
                    }),
                  ]),
                }),
              ]),
            })
          )
        })

        it("creates throw when duplicated inventory items", async () => {
          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-1" },
              adminHeaders
            )
          ).data.inventory_item

          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "l" },
                manage_inventory: true,
                inventory_items: [
                  {
                    inventory_item_id: inventoryItem1.id,
                    required_quantity: 4,
                  },
                  {
                    inventory_item_id: inventoryItem1.id,
                    required_quantity: 2,
                  },
                ],
              },
              {
                title: "No inventory",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: false,
              },
              {
                title: "Default Inventory",
                prices: [{ currency_code: "usd", amount: 100 }],
                manage_inventory: true,
              },
            ],
          }

          const error = await api
            .post(
              "/admin/products?fields=%2bvariants.inventory_items.inventory.*,%2bvariants.inventory_items.*",
              payload,
              adminHeaders
            )
            .catch((err) => err)

          expect(error.response.status).toEqual(400)
          expect(error.response.data.message).toMatch(
            new RegExp(
              "Cannot associate duplicate inventory items to variant\\(s\\) \\w+"
            )
          )
        })

        it("should throw an error when inventory item does not exist", async () => {
          const payload = {
            title: "Test product - 1",
            handle: "test-1",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Custom inventory 1",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "l" },
                manage_inventory: true,
                inventory_items: [
                  {
                    inventory_item_id: "does-not-exist",
                    required_quantity: 4,
                  },
                ],
              },
            ],
          }

          const error = await api
            .post("/admin/products", payload, adminHeaders)
            .catch((err) => err)

          expect(error.response.status).toEqual(400)
          expect(error.response.data).toEqual(
            expect.objectContaining({
              type: "invalid_data",
              message: "Inventory Items with ids: does-not-exist was not found",
            })
          )
        })
      })

      describe("POST /admin/products/:id/options/batch", () => {
        let colorOption
        let sizeOption

        beforeEach(async () => {
          colorOption = (
            await api.post(
              "/admin/product-options",
              { title: "Color", values: ["Red", "Blue"] },
              adminHeaders
            )
          ).data.product_option

          sizeOption = (
            await api.post(
              "/admin/product-options",
              { title: "Size", values: ["L", "M"] },
              adminHeaders
            )
          ).data.product_option
        })

        it("should link existing options to product", async () => {
          const payload = {
            add: [colorOption.id, sizeOption.id],
          }

          const response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            payload,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.product.options.length).toEqual(4) // 2 new ones and 2 it already had
          expect(response.data.product.options).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: baseProduct.options[0].id,
              }),
              expect.objectContaining({
                id: baseProduct.options[1].id,
              }),
              expect.objectContaining({
                id: colorOption.id,
              }),
              expect.objectContaining({
                id: sizeOption.id,
              }),
            ])
          )
        })

        it("should unlink existing options from product", async () => {
          let response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            {
              add: [colorOption.id, sizeOption.id],
            },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.product.options.length).toEqual(4) // 2 new ones and 2 it already had

          const payload = {
            remove: [colorOption.id, sizeOption.id],
          }

          response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            payload,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.product.options.length).toEqual(2)
        })

        it("should link a new options to product", async () => {
          const payload = {
            add: [
              colorOption.id,
              sizeOption.id,
              { title: "new", values: ["A", "B"] },
            ],
          }

          const response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            payload,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.product.options.length).toEqual(5) // 3 new ones and 2 it already had
          expect(response.data.product.options).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: colorOption.id,
              }),
              expect.objectContaining({
                id: sizeOption.id,
              }),
              expect.objectContaining({
                title: "new",
              }),
              expect.objectContaining({
                id: baseProduct.options[0].id,
              }),
              expect.objectContaining({
                id: baseProduct.options[1].id,
              }),
            ])
          )
        })

        it("should return the product's options in the order they were created and append linked options", async () => {
          expect(baseProduct.options.map((option) => option.title)).toEqual([
            "size",
            "color",
          ])
          expect(
            baseProduct.options[0].values.map((value) => value.value)
          ).toEqual(["large", "small"])

          const response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            { add: [colorOption.id, { title: "new", values: ["A", "B"] }] },
            adminHeaders
          )

          expect(
            response.data.product.options.map((option) => option.title)
          ).toEqual(["size", "color", "Color", "new"])
        })

        it("should reorder the product's options", async () => {
          const [baseSize, baseColor] = baseProduct.options

          const response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            {
              add: [sizeOption.id, { title: "Material", values: ["Cotton"] }],
              ranks: { Size: 0, color: 1, Material: 2, size: 3 },
            },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(
            response.data.product.options.map((option) => option.title)
          ).toEqual(["Size", "color", "Material", "size"])

          const product = (
            await api.get(
              `/admin/products/${baseProduct.id}?fields=options.id,variants.options.option_id`,
              adminHeaders
            )
          ).data.product

          expect(product.options.map((option) => option.id)).toEqual([
            sizeOption.id,
            baseColor.id,
            expect.any(String),
            baseSize.id,
          ])
          expect(
            product.variants[0].options.map((value) => value.option_id)
          ).toEqual([baseColor.id, baseSize.id])
        })

        it("should order the product's options as their ids are passed on update", async () => {
          const [baseSize, baseColor] = baseProduct.options

          const response = await api.post(
            `/admin/products/${baseProduct.id}`,
            { option_ids: [baseColor.id, baseSize.id] },
            adminHeaders
          )

          expect(
            response.data.product.options.map((option) => option.id)
          ).toEqual([baseColor.id, baseSize.id])
        })

        it("should throw when ranking an option that isn't linked to the product", async () => {
          const error = await api
            .post(
              `/admin/products/${baseProduct.id}/options/batch`,
              { ranks: { Color: 0 } },
              adminHeaders
            )
            .catch((e) => e)

          expect(error.response.status).toEqual(400)
          expect(error.response.data.message).toEqual(
            "Cannot rank product options that aren't linked to the product: [Color]"
          )
        })

        it("should rank the values of an exclusive option", async () => {
          const [baseSize] = baseProduct.options

          const response = await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            {
              update: [
                {
                  product_option_id: baseSize.id,
                  add: [{ value: "medium" }],
                  ranks: { small: 0, medium: 1, large: 2 },
                },
              ],
            },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(
            response.data.product.options
              .find((option) => option.id === baseSize.id)
              .values.map((value) => value.value)
          ).toEqual(["small", "medium", "large"])
        })

        it("should throw when ranking the values of a global option", async () => {
          await api.post(
            `/admin/products/${baseProduct.id}/options/batch`,
            { add: [sizeOption.id] },
            adminHeaders
          )

          const error = await api
            .post(
              `/admin/products/${baseProduct.id}/options/batch`,
              {
                update: [
                  {
                    product_option_id: sizeOption.id,
                    ranks: { M: 0, L: 1 },
                  },
                ],
              },
              adminHeaders
            )
            .catch((e) => e)

          expect(error.response.status).toEqual(400)
          expect(error.response.data.message).toEqual(
            `The values of global product options can only be ranked by updating the option itself: [${sizeOption.id}]`
          )

          const product = (
            await api.get(`/admin/products/${baseProduct.id}`, adminHeaders)
          ).data.product

          expect(
            product.options
              .find((option) => option.id === sizeOption.id)
              .values.map((value) => value.value)
          ).toEqual(["L", "M"])
        })
      })

      describe("testing for soft-deletion + uniqueness on handles, collection and variant properties", () => {
        it("successfully deletes a product", async () => {
          const response = await api
            .delete(`/admin/products/${baseProduct.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data).toEqual(
            expect.objectContaining({
              id: baseProduct.id,
              deleted: true,
            })
          )
        })

        it("successfully deletes a product and variants", async () => {
          const variantPre = (
            await api.get(
              `/admin/products/${baseProduct.id}/variants/${baseProduct.variants[0].id}`,
              adminHeaders
            )
          ).data.variant

          expect(variantPre).toBeTruthy()

          const response = await api
            .delete(`/admin/products/${baseProduct.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)

          expect(response.data).toEqual(
            expect.objectContaining({
              id: baseProduct.id,
              deleted: true,
            })
          )
          const variantPost = (
            await api.get(
              `/admin/products/${baseProduct.id}/variants/${baseProduct.variants[0].id}`,
              adminHeaders
            )
          ).data.variant

          expect(variantPost).not.toBeTruthy()
        })

        it("deletes product and inventory items that are only associated with that product's variants", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "loc" },
              adminHeaders
            )
          ).data.stock_location

          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-1" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem2 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-2-reused-across-products" },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/inventory-items/${inventoryItem1.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 8,
            },
            adminHeaders
          )

          await api.post(
            `/admin/inventory-items/${inventoryItem2.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 4,
            },
            adminHeaders
          )

          const productWithInventoryItems = (
            await api.post(
              `/admin/products`,
              {
                title: "Test product - 1",
                handle: "test-1",
                options: [{ title: "size", values: ["l"] }],
                shipping_profile_id: shippingProfile.id,
                variants: [
                  {
                    title: "Custom inventory 1",
                    prices: [{ currency_code: "usd", amount: 100 }],
                    manage_inventory: true,
                    options: { size: "l" },
                    inventory_items: [
                      {
                        inventory_item_id: inventoryItem1.id,
                        required_quantity: 4,
                      },
                      {
                        inventory_item_id: inventoryItem2.id,
                        required_quantity: 2,
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          // Another product that shares inventory item in the inventory kit
          await api.post(
            `/admin/products`,
            {
              title: "Test product - 2",
              handle: "test-2",
              options: [{ title: "size", values: ["l"] }],
              shipping_profile_id: shippingProfile.id,
              variants: [
                {
                  title: "W/ shared inventory item",
                  prices: [{ currency_code: "usd", amount: 100 }],
                  manage_inventory: true,
                  options: { size: "l" },
                  inventory_items: [
                    {
                      inventory_item_id: inventoryItem2.id,
                      required_quantity: 2,
                    },
                  ],
                },
              ],
            },
            adminHeaders
          )

          const response = await api
            .delete(
              `/admin/products/${productWithInventoryItems.id}`,
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data).toEqual(
            expect.objectContaining({ deleted: true })
          )

          const item1Response = await api
            .get(`/admin/inventory-items/${inventoryItem1.id}`, adminHeaders)
            .catch((err) => {
              return err.response
            })

          const item2Response = await api
            .get(`/admin/inventory-items/${inventoryItem2.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(item1Response.status).toEqual(404) // deleted since it's used only by the deleted product
          expect(item2Response.status).toEqual(200) // not deleted since it belongs to other products
          expect(item2Response.data.inventory_item).toEqual(
            expect.objectContaining({ id: inventoryItem2.id })
          )
        })

        it("successfully deletes a product when a linked inventory item was already deleted", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "loc" },
              adminHeaders
            )
          ).data.stock_location

          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-orphan-1" },
              adminHeaders
            )
          ).data.inventory_item

          const inventoryItem2 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-orphan-2" },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/inventory-items/${inventoryItem1.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 10,
            },
            adminHeaders
          )

          await api.post(
            `/admin/inventory-items/${inventoryItem2.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 5,
            },
            adminHeaders
          )

          const productWithInventory = (
            await api.post(
              `/admin/products`,
              {
                title: "Product with orphan link",
                handle: "product-orphan-link",
                options: [{ title: "size", values: ["m"] }],
                shipping_profile_id: shippingProfile.id,
                variants: [
                  {
                    title: "Variant with orphan inventory link",
                    prices: [{ currency_code: "usd", amount: 100 }],
                    manage_inventory: true,
                    options: { size: "m" },
                    inventory_items: [
                      {
                        inventory_item_id: inventoryItem1.id,
                        required_quantity: 1,
                      },
                      {
                        inventory_item_id: inventoryItem2.id,
                        required_quantity: 1,
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          // Delete one inventory item directly via the module service,
          // bypassing the workflow that would clean up the link.
          // This creates an orphan link (variant still references a
          // deleted inventory item).
          const inventoryModule = getContainer().resolve(Modules.INVENTORY)
          await inventoryModule.deleteInventoryItems(inventoryItem1.id)

          // Deleting the product should succeed despite the orphan link
          const response = await api.delete(
            `/admin/products/${productWithInventory.id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data).toEqual(
            expect.objectContaining({ deleted: true })
          )

          // The remaining inventory item should also be deleted since it
          // was only associated with this product's variant
          const item2Response = await api
            .get(`/admin/inventory-items/${inventoryItem2.id}`, adminHeaders)
            .catch((err) => err.response)

          expect(item2Response.status).toEqual(404)
        })

        it("should throw if product that has a reservation is being deleted", async () => {
          const stockLocation = (
            await api.post(
              `/admin/stock-locations`,
              { name: "loc" },
              adminHeaders
            )
          ).data.stock_location

          const inventoryItem1 = (
            await api.post(
              `/admin/inventory-items`,
              { sku: "inventory-1" },
              adminHeaders
            )
          ).data.inventory_item

          await api.post(
            `/admin/inventory-items/${inventoryItem1.id}/location-levels`,
            {
              location_id: stockLocation.id,
              stocked_quantity: 8,
            },
            adminHeaders
          )

          const productWithInventoryItems = (
            await api.post(
              `/admin/products`,
              {
                title: "Test product - 1",
                handle: "test-1",
                options: [{ title: "size", values: ["l"] }],
                shipping_profile_id: shippingProfile.id,
                variants: [
                  {
                    title: "Custom inventory 1",
                    prices: [{ currency_code: "usd", amount: 100 }],
                    manage_inventory: true,
                    options: { size: "l" },
                    inventory_items: [
                      {
                        inventory_item_id: inventoryItem1.id,
                        required_quantity: 4,
                      },
                    ],
                  },
                ],
              },
              adminHeaders
            )
          ).data.product

          const reservation = (
            await api.post(
              `/admin/reservations`,
              {
                line_item_id: "line-item-id-1",
                inventory_item_id: inventoryItem1.id,
                location_id: stockLocation.id,
                description: "test description",
                quantity: 1,
              },
              adminHeaders
            )
          ).data.reservation

          const response = await api
            .delete(
              `/admin/products/${productWithInventoryItems.id}`,
              adminHeaders
            )
            .catch((err) => {
              return err.response
            })

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `Cannot remove following inventory item(s) since they have reservations: [${inventoryItem1.id}].`
          )
        })

        // TODO: Enable with http calls
        it.skip("successfully deletes a product variant and its associated prices", async () => {
          // // Validate that the price exists
          // const pricePre = await dbConnection.manager.findOne(MoneyAmount, {
          //   where: { id: "test-price" },
          // })
          // expect(pricePre).toBeTruthy()
          // // Soft delete the variant
          // const response = await api.delete(
          //   "/admin/products/test-product/variants/test-variant",
          //   adminHeaders
          // )
          // expect(response.status).toEqual(200)
          // // Validate that the price was deleted
          // const pricePost = await dbConnection.manager.findOne(MoneyAmount, {
          //   where: { id: "test-price" },
          // })
          // expect(pricePost).not.toBeTruthy()
          // // Validate that the price still exists in the DB with deleted_at
          // const optValDeleted = await dbConnection.manager.findOne(
          //   MoneyAmount,
          //   {
          //     where: {
          //       id: "test-price",
          //     },
          //     withDeleted: true,
          //   }
          // )
          // expect(optValDeleted).toEqual(
          //   expect.objectContaining({
          //     deleted_at: expect.any(Date),
          //     id: "test-price",
          //   })
          // )
        })

        // TODO: Enable with http calls
        it.skip("successfully deletes a product and any prices associated with one of its variants", async () => {
          // // Validate that the price exists
          // const pricePre = await dbConnection.manager.findOne(MoneyAmount, {
          //   where: { id: "test-price" },
          // })
          // expect(pricePre).toBeTruthy()
          // // Soft delete the product
          // const response = await api.delete(
          //   "/admin/products/test-product",
          //   adminHeaders
          // )
          // expect(response.status).toEqual(200)
          // // Validate that the price has been deleted
          // const pricePost = await dbConnection.manager.findOne(MoneyAmount, {
          //   where: { id: "test-price" },
          // })
          // expect(pricePost).not.toBeTruthy()
          // // Validate that the price still exists in the DB with deleted_at
          // const optValDeleted = await dbConnection.manager.findOne(
          //   MoneyAmount,
          //   {
          //     where: {
          //       id: "test-price",
          //     },
          //     withDeleted: true,
          //   }
          // )
          // expect(optValDeleted).toEqual(
          //   expect.objectContaining({
          //     deleted_at: expect.any(Date),
          //     id: "test-price",
          //   })
          // )
        })

        it("successfully creates product with soft-deleted product handle and deletes it again", async () => {
          // First we soft-delete the product
          const response = await api
            .delete(`/admin/products/${baseProduct.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.id).toEqual(baseProduct.id)

          // Lets try to create a product with same handle as deleted one
          const payload = {
            title: baseProduct.title,
            handle: baseProduct.handle,
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "x" },
              },
            ],
          }

          const res = await api.post("/admin/products", payload, adminHeaders)

          expect(res.status).toEqual(200)
          expect(res.data.product.handle).toEqual(baseProduct.handle)

          // Delete product again to ensure uniqueness is enforced in all cases
          const response2 = await api
            .delete(`/admin/products/${res.data.product.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response2.status).toEqual(200)
          expect(response2.data.id).toEqual(res.data.product.id)
        })

        it("should fail when creating a product with a handle that already exists", async () => {
          // Lets try to create a product with same handle as deleted one
          const payload = {
            title: baseProduct.title,
            handle: baseProduct.handle,
            description: "test-product-description",
            options: [{ title: "size", values: ["x", "l"] }],
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Test variant",
                prices: [{ currency_code: "usd", amount: 100 }],
                options: { size: "x" },
              },
            ],
          }

          try {
            await api.post("/admin/products", payload, adminHeaders)
          } catch (error) {
            expect(error.response.data.message).toMatch(
              "Product with handle: base-product, already exists."
            )
          }
        })

        it("successfully deletes product collection", async () => {
          // First we soft-delete the product collection
          const response = await api
            .delete(`/admin/collections/${baseCollection.id}`, adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(response.status).toEqual(200)
          expect(response.data.id).toEqual(baseCollection.id)
        })

        it("successfully creates soft-deleted product collection", async () => {
          const response = await api.delete(
            `/admin/collections/${baseCollection.id}`,
            adminHeaders
          )
          expect(response.status).toEqual(200)
          expect(response.data.id).toEqual(baseCollection.id)

          // Lets try to create a product collection with same handle as deleted one
          const payload = {
            title: "Another test collection",
            handle: baseCollection.handle,
          }

          const res = await api.post(
            "/admin/collections",
            payload,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.collection.handle).toEqual(baseCollection.handle)
        })

        it("should fail when creating a collection with a handle that already exists", async () => {
          // Lets try to create a collection with same handle as deleted one
          const payload = {
            title: "Another test collection",
            handle: baseCollection.handle,
          }

          try {
            await api.post("/admin/collections", payload, adminHeaders)
          } catch (error) {
            expect(error.response.data.message).toMatch(
              `Product collection with handle: ${baseCollection.handle}, already exists.`
            )
          }
        })

        it("successfully creates soft-deleted product variant", async () => {
          const variant = baseProduct.variants[0]
          const response = await api.delete(
            `/admin/products/${baseProduct.id}/variants/${variant.id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.id).toEqual(baseProduct.variants[0].id)

          const payload = {
            title: "Second variant",
            sku: "new-sku",
            ean: "new-ean",
            upc: "new-upc",
            barcode: "new-barcode",
            prices: [
              {
                currency_code: "usd",
                amount: 100,
              },
            ],
          }

          const res = await api.post(
            `/admin/products/${baseProduct.id}/variants`,
            payload,
            adminHeaders
          )

          expect(res.status).toEqual(200)
          expect(res.data.product.variants).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "Second variant",
                sku: "new-sku",
                ean: "new-ean",
                upc: "new-upc",
                barcode: "new-barcode",
              }),
            ])
          )
        })
      })

      describe("DELETE /admin/products/:id/variants/:variant_id", () => {
        it("deletes a variant that belongs to the product in the URL", async () => {
          const variant = baseProduct.variants[0]

          const response = await api.delete(
            `/admin/products/${baseProduct.id}/variants/${variant.id}`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data).toEqual(
            expect.objectContaining({
              id: variant.id,
              object: "variant",
              deleted: true,
              parent: expect.objectContaining({ id: baseProduct.id }),
            })
          )
        })

        it("returns 404 and keeps the variant when it belongs to another product", async () => {
          const variant = publishedProduct.variants[0]

          const error = await api
            .delete(
              `/admin/products/${baseProduct.id}/variants/${variant.id}`,
              adminHeaders
            )
            .catch((e) => e)

          expect(error.response.status).toEqual(404)
          expect(error.response.data.message).toEqual(
            `Variant with id: ${variant.id} was not found on product with id: ${baseProduct.id}`
          )

          const persisted = (
            await api.get(
              `/admin/products/${publishedProduct.id}/variants/${variant.id}`,
              adminHeaders
            )
          ).data.variant

          expect(persisted.id).toEqual(variant.id)
        })

        it("keeps the existing response when the variant does not exist", async () => {
          const response = await api.delete(
            `/admin/products/${baseProduct.id}/variants/variant_does_not_exist`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data).toEqual(
            expect.objectContaining({
              id: "variant_does_not_exist",
              object: "variant",
              deleted: true,
            })
          )
        })
      })

      describe("POST /admin/products/:id/variants/:id", () => {
        it("successfully updates variant without prices", async () => {
          const res = await api
            .post(
              `/admin/products/${baseProduct.id}/variants/${baseProduct.variants[0].id}`,
              {
                title: "Updated variant",
              },
              adminHeaders
            )
            .catch((err) => {
              console.log(err)
            })

          expect(res.status).toEqual(200)
          expect(
            res.data.product.variants.find(
              (v) => v.id === baseProduct.variants[0].id
            )?.title
          ).toEqual("Updated variant")
        })

        it("updates multiple options in the same call", async () => {
          const baseVariant = baseProduct.variants[0]
          const updatedProduct = (
            await api.post(
              `/admin/products/${baseProduct.id}/variants/${baseVariant.id}`,
              {
                title: "Updated variant",
                options: {
                  size: "small",
                  color: "green",
                },
              },
              adminHeaders
            )
          ).data.product

          const updatedOptions = updatedProduct.variants.find(
            (v) => v.id === baseVariant.id
          ).options

          expect(updatedOptions).toHaveLength(2)
          expect(updatedOptions).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                value: "small",
              }),
              expect.objectContaining({
                value: "green",
              }),
            ])
          )
        })
      })

      describe("batch methods", () => {
        it("successfully creates, updates, and deletes products", async () => {
          const createPayload = getProductFixture({
            weight: 100,
            length: 200,
            height: 300,
            width: 400,
            title: "Test batch create",
            handle: "test-batch-create",
            shipping_profile_id: shippingProfile.id,
          })

          const updatePayload = {
            weight: 101,
            length: 201,
            height: 301,
            width: 401,
            id: publishedProduct.id,
            title: "Test batch update",
          }

          const response = await api.post(
            "/admin/products/batch",
            {
              create: [createPayload],
              update: [updatePayload],
              delete: [baseProduct.id],
            },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.created).toHaveLength(1)
          expect(response.data.updated).toHaveLength(1)
          expect(response.data.deleted.ids).toHaveLength(1)

          expect(response.data.created).toEqual([
            expect.objectContaining({
              title: "Test batch create",
            }),
          ])

          expect(response.data.updated).toEqual([
            expect.objectContaining({
              title: "Test batch update",
            }),
          ])

          expect(response.data.deleted).toEqual(
            expect.objectContaining({ ids: [baseProduct.id] })
          )

          const dbData = (await api.get("/admin/products", adminHeaders)).data
            .products

          expect(dbData).toHaveLength(3)
          expect(dbData).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "Test batch create",
              }),
              expect.objectContaining({
                title: "Test batch update",
              }),
            ])
          )
        })

        it("should successfully delete products", async () => {
          const response = await api.post(
            "/admin/products/batch",
            { delete: [baseProduct.id] },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.created).toHaveLength(0)
          expect(response.data.updated).toHaveLength(0)
          expect(response.data.deleted.ids).toHaveLength(1)

          expect(response.data.created).toEqual([])
          expect(response.data.updated).toEqual([])
          expect(response.data.deleted).toEqual(
            expect.objectContaining({ ids: [baseProduct.id] })
          )
        })

        it("successfully creates, updates, and deletes product variants", async () => {
          const productWithMultipleVariants = getProductFixture({
            title: "Test batch variants",
            handle: "test-batch-variants",
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Variant 1",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 100,
                  },
                ],
              },
              {
                title: "Variant 2",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 200,
                  },
                ],
              },
            ],
          })

          const createdProduct = (
            await api.post(
              "/admin/products",
              productWithMultipleVariants,
              adminHeaders
            )
          ).data.product

          const createPayload = {
            title: "Test batch create variant",
            prices: [
              {
                currency_code: "usd",
                amount: 20,
              },
              {
                currency_code: "dkk",
                amount: 10,
              },
            ],
          }

          const updatePayload = {
            id: createdProduct.variants[0].id,
            title: "Test batch update variant",
          }

          const response = await api.post(
            `/admin/products/${createdProduct.id}/variants/batch`,
            {
              create: [createPayload],
              update: [updatePayload],
              delete: [createdProduct.variants[1].id],
            },
            adminHeaders
          )

          const dbData = (
            await api.get(`/admin/products/${createdProduct.id}`, adminHeaders)
          ).data.product.variants

          expect(response.status).toEqual(200)
          expect(dbData).toHaveLength(2)
          expect(dbData).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                title: "Test batch create variant",
              }),
              expect.objectContaining({
                title: "Test batch update variant",
              }),
            ])
          )
        })

        it("should preserve variant prices when batch updating variants", async () => {
          const productWithMultipleVariants = getProductFixture({
            title: "Test batch variants",
            handle: "test-batch-variants",
            shipping_profile_id: shippingProfile.id,
            variants: [
              {
                title: "Variant 1",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 100,
                  },
                ],
              },
              {
                title: "Variant 2",
                prices: [
                  {
                    currency_code: "usd",
                    amount: 200,
                  },
                ],
              },
            ],
          })

          const createdProduct = (
            await api.post(
              "/admin/products",
              productWithMultipleVariants,
              adminHeaders
            )
          ).data.product

          const variant1Id = createdProduct.variants.find(
            (v) => v.title === "Variant 1"
          ).id

          const variant2Id = createdProduct.variants.find(
            (v) => v.title === "Variant 2"
          ).id

          const updatePayload1 = {
            id: variant1Id,
            title: "Test batch update variant",
          }

          const updatePayload2 = {
            id: variant2Id,
            prices: [{ currency_code: "usd", amount: 300 }],
          }

          const response = await api.post(
            `/admin/products/${createdProduct.id}/variants/batch`,
            {
              update: [updatePayload1, updatePayload2],
            },
            adminHeaders
          )

          const dbData = (
            await api.get(
              `/admin/products/${createdProduct.id}?fields=*variants.prices`,
              adminHeaders
            )
          ).data.product.variants

          expect(response.status).toEqual(200)
          expect(dbData).toHaveLength(2)
          expect(dbData).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: variant1Id,
                title: "Test batch update variant",
                prices: expect.arrayContaining([
                  // updated title but price remains the same
                  expect.objectContaining({
                    currency_code: "usd",
                    amount: 100,
                  }),
                ]),
              }),
              expect.objectContaining({
                id: variant2Id,
                prices: expect.arrayContaining([
                  expect.objectContaining({
                    // updated price
                    currency_code: "usd",
                    amount: 300,
                  }),
                ]),
              }),
            ])
          )
        })

        it("successfully adds and removes products to a collection", async () => {
          const response = await api.post(
            `/admin/collections/${baseCollection.id}/products`,
            {
              add: [publishedProduct.id],
              remove: [baseProduct.id],
            },
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data.collection).toBeTruthy()

          const collection = (
            await api.get(
              `/admin/collections/${baseCollection.id}?fields=*products`,
              adminHeaders
            )
          ).data.collection

          expect(collection.products).toHaveLength(1)
          expect(collection.products[0]).toEqual(
            expect.objectContaining({
              id: publishedProduct.id,
            })
          )
        })

        // https://linear.app/medusajs/issue/SUP-1631/price-differences
        it("should successfully handle successive updates on prices", async () => {
          const response = await api.post(
            "/admin/products/batch",
            {
              create: [
                getProductFixture({
                  title: "title1",
                  variants: [
                    {
                      title: "variant1",
                      prices: [{ currency_code: "usd", amount: 100 }],
                    },
                  ],
                }),
                getProductFixture({
                  title: "title2",
                  variants: [
                    {
                      title: "variant2",
                      prices: [{ currency_code: "usd", amount: 200 }],
                    },
                  ],
                }),
                getProductFixture({
                  title: "title3",
                  variants: [
                    {
                      title: "variant3",
                      prices: [{ currency_code: "usd", amount: 300 }],
                    },
                  ],
                }),
              ],
              update: [],
              delete: [baseProduct.id],
            },
            adminHeaders
          )
          const created = response.data.created
          const created1 = created.find((p) => p.title === "title1")
          const created2 = created.find((p) => p.title === "title2")
          const created3 = created.find((p) => p.title === "title3")

          // Update the first and third product price to shuffle their order in the DB
          await api.post(
            `/admin/products/batch`,
            {
              update: [
                {
                  id: created1.id,
                  variants: [
                    {
                      id: created1.variants[0].id,
                      prices: [{ currency_code: "usd", amount: 101 }],
                    },
                  ],
                },
                {
                  id: created3.id,
                  variants: [
                    {
                      id: created3.variants[0].id,
                      prices: [{ currency_code: "usd", amount: 301 }],
                    },
                  ],
                },
              ],
            },
            adminHeaders
          )

          // Update all products now
          await api.post(
            `/admin/products/batch`,
            {
              update: [
                {
                  id: created1.id,
                  variants: [
                    {
                      id: created1.variants[0].id,
                      prices: [{ currency_code: "usd", amount: 102 }],
                    },
                  ],
                },
                {
                  id: created2.id,
                  variants: [
                    {
                      id: created2.variants[0].id,
                      prices: [{ currency_code: "usd", amount: 202 }],
                    },
                  ],
                },
                {
                  id: created3.id,
                  variants: [
                    {
                      id: created3.variants[0].id,
                      prices: [{ currency_code: "usd", amount: 302 }],
                    },
                  ],
                },
              ],
            },
            adminHeaders
          )

          // Get the first product
          const product1 = (
            await api.get(`/admin/products/${created1.id}`, adminHeaders)
          ).data.product
          const product2 = (
            await api.get(`/admin/products/${created2.id}`, adminHeaders)
          ).data.product
          const product3 = (
            await api.get(`/admin/products/${created3.id}`, adminHeaders)
          ).data.product
          expect(product1.variants[0].prices[0].amount).toEqual(102)
          expect(product2.variants[0].prices[0].amount).toEqual(202)
          expect(product3.variants[0].prices[0].amount).toEqual(302)
        })
      })

      // TODO: Discuss how this should be handled
      describe.skip("GET /admin/products/tag-usage", () => {
        it("successfully gets the tags usage", async () => {
          const res = await api
            .get("/admin/products/tag-usage", adminHeaders)
            .catch((err) => {
              console.log(err)
            })

          expect(res.status).toEqual(200)
          expect(res.data.tags.length).toEqual(3)
          expect(res.data.tags).toEqual(
            expect.arrayContaining([
              { id: "tag1", usage_count: "2", value: "123" },
              { id: "tag3", usage_count: "2", value: "1235" },
              { id: "tag4", usage_count: "1", value: "1234" },
            ])
          )
        })
      })

      describe("POST /admin/products/:id/images/:image_id/variants/batch", () => {
        it("should batch assign and remove variants from images", async () => {
          // Create a product with multiple images
          const productWithMultipleImages = await api.post(
            "/admin/products",
            {
              title: "product with multiple images",
              status: "published",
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
            },
            adminHeaders
          )

          const product = productWithMultipleImages.data.product

          const variant1Response = await api.post(
            `/admin/products/${product.id}/variants`,
            {
              title: "variant 1",
              options: { size: "large", color: "red" },
              prices: [{ currency_code: "usd", amount: 100 }],
            },
            adminHeaders
          )

          const variant2Response = await api.post(
            `/admin/products/${product.id}/variants`,
            {
              title: "variant 2",
              options: { size: "small", color: "blue" },
              prices: [{ currency_code: "usd", amount: 200 }],
            },
            adminHeaders
          )

          const variant1 = variant1Response.data.product.variants.find(
            (v) => v.title === "variant 1"
          )
          const variant2 = variant2Response.data.product.variants.find(
            (v) => v.title === "variant 2"
          )

          const addResponse = await api.post(
            `/admin/products/${product.id}/images/${product.images[0].id}/variants/batch`,
            {
              add: [variant1.id, variant2.id],
            },
            adminHeaders
          )

          expect(addResponse.status).toBe(200)
          expect(addResponse.data.added).toHaveLength(2)
          expect(addResponse.data.added).toContain(variant1.id)
          expect(addResponse.data.added).toContain(variant2.id)

          const addResponse2 = await api.post(
            `/admin/products/${product.id}/images/${product.images[1].id}/variants/batch`,
            {
              add: [variant1.id],
            },
            adminHeaders
          )

          expect(addResponse2.status).toBe(200)
          expect(addResponse2.data.added).toHaveLength(1)
          expect(addResponse2.data.added).toContain(variant1.id)

          const variant1WithImages = await api.get(
            `/admin/products/${product.id}/variants/${variant1.id}?fields=*images`,
            adminHeaders
          )

          const variant2WithImages = await api.get(
            `/admin/products/${product.id}/variants/${variant2.id}?fields=*images`,
            adminHeaders
          )

          expect(variant1WithImages.data.variant.images).toHaveLength(3)

          // Variant 1 should have both images (first and second)
          expect(variant1WithImages.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: product.images[0].id, // Variant image
              }),
              expect.objectContaining({
                id: product.images[1].id, // Variant image
              }),
              expect.objectContaining({
                id: product.images[2].id, // General product image
              }),
            ])
          )

          expect(variant2WithImages.data.variant.images).toHaveLength(2)

          // Variant 2 should have the first image
          expect(variant2WithImages.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: product.images[0].id, // Variant image
              }),
              expect.objectContaining({
                id: product.images[2].id, // General product image
              }),
            ])
          )

          const removeResponse = await api.post(
            `/admin/products/${product.id}/images/${product.images[0].id}/variants/batch`,
            {
              remove: [variant1.id],
            },
            adminHeaders
          )

          expect(removeResponse.status).toBe(200)
          expect(removeResponse.data.removed).toHaveLength(1)
          expect(removeResponse.data.removed).toContain(variant1.id)

          const variant1WithImagesAfterRemove = await api.get(
            `/admin/products/${product.id}/variants/${variant1.id}?fields=*images`,
            adminHeaders
          )

          expect(
            variant1WithImagesAfterRemove.data.variant.images
          ).toHaveLength(2)
          expect(variant1WithImagesAfterRemove.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                id: product.images[1].id, // Variant image
              }),
              expect.objectContaining({
                id: product.images[2].id, // General product image
              }),
            ])
          )

          const variant2WithImagesAfterRemove = await api.get(
            `/admin/products/${product.id}/variants/${variant2.id}?fields=*images`,
            adminHeaders
          )

          expect(
            variant2WithImagesAfterRemove.data.variant.images
          ).toHaveLength(2)
          expect(variant2WithImagesAfterRemove.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                // Removed from the first variant but still on the second
                id: product.images[0].id,
              }),
              expect.objectContaining({
                id: product.images[2].id,
              }),
            ])
          )
        })
      })

      describe("GET /admin/products/:id/variants/:variant_id/images", () => {
        let product
        let variant1
        let variant2

        beforeEach(async () => {
          product = (
            await api.post(
              "/admin/products",
              {
                title: "product with variant images",
                options: [{ title: "size", values: ["large", "small"] }],
                images: [100, 200, 300, 400].map((size) => ({
                  url: `https://via.placeholder.com/${size}`,
                })),
                variants: ["large", "small"].map((size) => ({
                  title: size,
                  options: { size },
                  prices: [],
                })),
              },
              adminHeaders
            )
          ).data.product
          variant1 = product.variants.find((v) => v.title === "large")
          variant2 = product.variants.find((v) => v.title === "small")

          await api.post(
            `/admin/products/${product.id}/variants/${variant1.id}/images/batch`,
            { add: [product.images[0].id, product.images[1].id] },
            adminHeaders
          )
          await api.post(
            `/admin/products/${product.id}/variants/${variant2.id}/images/batch`,
            { add: [product.images[1].id, product.images[2].id] },
            adminHeaders
          )
        })

        it("should list only the images linked to the variant", async () => {
          const response = await api.get(
            `/admin/products/${product.id}/variants/${variant1.id}/images?order=rank`,
            adminHeaders
          )

          expect(response.status).toEqual(200)
          expect(response.data).toEqual({
            images: [product.images[0], product.images[1]].map((image) =>
              expect.objectContaining({ id: image.id, url: image.url })
            ),
            count: 2,
            offset: 0,
            limit: 50,
          })
          expect(response.data.images[0]).not.toHaveProperty("variants")
        })

        it("should paginate the images and select their fields", async () => {
          const response = await api.get(
            `/admin/products/${product.id}/variants/${variant2.id}/images?order=rank&limit=1&offset=1&fields=id`,
            adminHeaders
          )

          expect(response.data).toEqual({
            images: [{ id: product.images[2].id }],
            count: 2,
            offset: 1,
            limit: 1,
          })
        })

        it("should not list the images of a variant of another product", async () => {
          const response = await api.get(
            `/admin/products/${baseProduct.id}/variants/${variant1.id}/images`,
            adminHeaders
          )

          expect(response.data.images).toEqual([])
          expect(response.data.count).toEqual(0)
        })
      })

      describe("POST /admin/products/:id/variants/:variant_id/images/batch", () => {
        it("should batch manage images for a specific variant", async () => {
          // Create a product with multiple images and variants
          const productWithMultipleImages = await api.post(
            "/admin/products",
            {
              title: "product for variant image batch management",
              status: "published",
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
                {
                  url: "https://via.placeholder.com/400",
                },
              ],
              variants: [
                {
                  title: "variant 1",
                  options: { size: "large", color: "red" },
                  prices: [{ currency_code: "usd", amount: 100 }],
                },
                {
                  title: "variant 2",
                  options: { size: "small", color: "blue" },
                  prices: [{ currency_code: "usd", amount: 200 }],
                },
              ],
            },
            adminHeaders
          )

          const product = productWithMultipleImages.data.product
          const variant1 = product.variants.find((v) => v.title === "variant 1")
          const variant2 = product.variants.find((v) => v.title === "variant 2")

          // First, assign some images to variant1
          const initialAssignResponse = await api.post(
            `/admin/products/${product.id}/variants/${variant1.id}/images/batch`,
            {
              add: [product.images[0].id, product.images[1].id],
            },
            adminHeaders
          )

          expect(initialAssignResponse.status).toBe(200)
          expect(initialAssignResponse.data.added).toHaveLength(2)
          expect(initialAssignResponse.data.added).toEqual(
            expect.arrayContaining([product.images[0].id, product.images[1].id])
          )

          // Now batch manage images for variant1: add one more, remove one
          const batchResponse = await api.post(
            `/admin/products/${product.id}/variants/${variant1.id}/images/batch`,
            {
              add: [product.images[2].id],
              remove: [product.images[0].id],
            },
            adminHeaders
          )

          expect(batchResponse.status).toBe(200)
          expect(batchResponse.data.added).toHaveLength(1)
          expect(batchResponse.data.added).toEqual(
            expect.arrayContaining([product.images[2].id])
          )
          expect(batchResponse.data.removed).toHaveLength(1)
          expect(batchResponse.data.removed).toEqual(
            expect.arrayContaining([product.images[0].id])
          )

          // Verify the final state by checking variant1 images
          const variant1WithImages = await api.get(
            `/admin/products/${product.id}/variants/${variant1.id}?fields=*images`,
            adminHeaders
          )

          // Should have 3 images: images[0] and images[3] (general product image), images[1] and images[2] variant scoped
          expect(variant1WithImages.data.variant.images).toHaveLength(4)
          expect(variant1WithImages.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ id: product.images[0].id }),
              expect.objectContaining({ id: product.images[1].id }),
              expect.objectContaining({ id: product.images[2].id }),
              expect.objectContaining({ id: product.images[3].id }),
            ])
          )

          // Verify variant2
          const variant2WithImages = await api.get(
            `/admin/products/${product.id}/variants/${variant2.id}?fields=*images`,
            adminHeaders
          )

          // Should only have the general product image
          expect(variant2WithImages.data.variant.images).toHaveLength(2)
          expect(variant2WithImages.data.variant.images).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ id: product.images[0].id }),
              expect.objectContaining({ id: product.images[3].id }),
            ])
          )
        })
      })
    })
  },
})
