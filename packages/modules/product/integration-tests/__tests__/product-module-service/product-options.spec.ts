import { IProductModuleService } from "@medusajs/framework/types"
import {
  Modules,
  ProductStatus,
  toMikroORMEntity,
} from "@medusajs/framework/utils"
import { Product, ProductOption } from "@models"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { ProductProductOption } from "../../../src/models"

jest.setTimeout(30000)

moduleIntegrationTestRunner<IProductModuleService>({
  moduleName: Modules.PRODUCT,
  testSuite: ({ MikroOrmWrapper, service }) => {
    describe("ProductModuleService product options", () => {
      let optionOne: ProductOption
      let optionTwo: ProductOption
      let productOne: Product
      let productTwo: Product

      beforeEach(async () => {
        const testManager = await MikroOrmWrapper.forkManager()

        // Create products
        productOne = testManager.create(toMikroORMEntity(Product), {
          id: "product-1",
          title: "product 1",
          handle: "product-1",
          status: ProductStatus.PUBLISHED,
        })

        productTwo = testManager.create(toMikroORMEntity(Product), {
          id: "product-2",
          title: "product 2",
          handle: "product-2",
          status: ProductStatus.PUBLISHED,
        })

        // Create options (without linking products yet)
        optionOne = testManager.create(toMikroORMEntity(ProductOption), {
          id: "option-1",
          title: "option 1",
        })

        optionTwo = testManager.create(toMikroORMEntity(ProductOption), {
          id: "option-2",
          title: "option 2",
        })

        // Create pivot entities to link products ↔ options
        const productOptionOneLink = testManager.create(
          toMikroORMEntity(ProductProductOption),
          {
            id: "prodopt-1",
            product: productOne,
            product_option: optionOne,
          }
        )

        const productOptionTwoLink = testManager.create(
          toMikroORMEntity(ProductProductOption),
          {
            id: "prodopt-2",
            product: productTwo,
            product_option: optionTwo,
          }
        )

        // Persist everything
        await testManager.persistAndFlush([
          productOne,
          productTwo,
          optionOne,
          optionTwo,
          productOptionOneLink,
          productOptionTwoLink,
        ])
      })

      describe("listOptions", () => {
        it("should return options and count queried by ID", async () => {
          const options = await service.listProductOptions({
            id: optionOne.id,
          })

          expect(options).toEqual([
            expect.objectContaining({
              id: optionOne.id,
            }),
          ])
        })

        it("should return options and count based on the options and filter parameter", async () => {
          let options = await service.listProductOptions(
            {
              id: optionOne.id,
            },
            {
              take: 1,
            }
          )

          expect(options).toEqual([
            expect.objectContaining({
              id: optionOne.id,
            }),
          ])

          options = await service.listProductOptions({}, { take: 1, skip: 1 })

          expect(options).toEqual([
            expect.objectContaining({
              id: optionTwo.id,
            }),
          ])
        })

        it("should return only requested fields and relations for options", async () => {
          const options = await service.listProductOptions(
            {
              id: optionOne.id,
            },
            {
              select: ["title", "products.id"],
              relations: ["products"],
              take: 1,
            }
          )

          expect(options).toEqual([
            {
              id: optionOne.id,
              title: optionOne.title,
              products: [
                {
                  id: productOne.id,
                },
              ],
            },
          ])
        })
      })

      describe("listAndCountOptions", () => {
        it("should return options and count queried by ID", async () => {
          const [options, count] = await service.listAndCountProductOptions({
            id: optionOne.id,
          })

          expect(count).toEqual(1)
          expect(options).toEqual([
            expect.objectContaining({
              id: optionOne.id,
            }),
          ])
        })

        it("should return options and count based on the options and filter parameter", async () => {
          let [options, count] = await service.listAndCountProductOptions(
            {
              id: optionOne.id,
            },
            {
              take: 1,
            }
          )

          expect(count).toEqual(1)
          expect(options).toEqual([
            expect.objectContaining({
              id: optionOne.id,
            }),
          ])
          ;[options, count] = await service.listAndCountProductOptions(
            {},
            { take: 1 }
          )

          expect(count).toEqual(2)
          ;[options, count] = await service.listAndCountProductOptions(
            {},
            { take: 1, skip: 1 }
          )

          expect(count).toEqual(2)
          expect(options).toEqual([
            expect.objectContaining({
              id: optionTwo.id,
            }),
          ])
        })

        it("should return only requested fields and relations for options", async () => {
          const [options, count] = await service.listAndCountProductOptions(
            {
              id: optionOne.id,
            },
            {
              select: ["title", "products.id"],
              relations: ["products"],
              take: 1,
            }
          )

          expect(count).toEqual(1)
          expect(options).toEqual([
            {
              id: optionOne.id,
              title: optionOne.title,
              products: [
                {
                  id: productOne.id,
                },
              ],
            },
          ])
        })
      })

      describe("retrieveOption", () => {
        it("should return the requested option", async () => {
          const option = await service.retrieveProductOption(optionOne.id)

          expect(option).toEqual(
            expect.objectContaining({
              id: optionOne.id,
            })
          )
        })

        it("should return requested attributes when requested through config", async () => {
          const option = await service.retrieveProductOption(optionOne.id, {
            select: ["id", "products.handle", "products.title"],
            relations: ["products"],
          })

          expect(option).toEqual(
            expect.objectContaining({
              id: optionOne.id,
              products: [
                {
                  id: "product-1",
                  handle: "product-1",
                  title: "product 1",
                },
              ],
            })
          )
        })

        it("should throw an error when a option with ID does not exist", async () => {
          let error

          try {
            await service.retrieveProductOption("does-not-exist")
          } catch (e) {
            error = e
          }

          expect(error.message).toEqual(
            `ProductOption with id: does-not-exist was not found`
          )
        })
      })

      describe("deleteOptions", () => {
        const optionId = "option-1"

        it("should delete the product option given an ID successfully", async () => {
          await service.deleteProductOptions([optionId])

          const options = await service.listProductOptions({
            id: optionId,
          })

          expect(options).toHaveLength(0)
        })
      })

      describe("updateOptions", () => {
        const optionId = "option-1"

        it("should update the title of the option successfully", async () => {
          await service.upsertProductOptions([
            {
              id: optionId,
              title: "new test",
            },
          ])

          const productOption = await service.retrieveProductOption(optionId)

          expect(productOption.title).toEqual("new test")
        })

        it("should throw an error when an id does not exist", async () => {
          let error

          try {
            await service.updateProductOptions("does-not-exist", {})
          } catch (e) {
            error = e
          }

          expect(error.message).toEqual(
            `ProductOption with id: does-not-exist was not found`
          )
        })

        it("should throw when changing a global option to exclusive", async () => {
          let error

          try {
            await service.updateProductOptions(optionId, {
              is_exclusive: true,
            })
          } catch (e) {
            error = e
          }

          expect(error?.message).toEqual(
            `Cannot change product option: ${optionId} from global to exclusive.`
          )
        })

        it("should currently allow changing an exclusive option to global", async () => {
          const [exclusiveOption] = await service.createProductOptions([
            {
              title: "exclusive option",
              is_exclusive: true,
              values: ["v1"],
            },
          ])

          expect(exclusiveOption.is_exclusive).toBe(true)

          const updated = await service.updateProductOptions(
            exclusiveOption.id,
            { is_exclusive: false }
          )

          expect(updated.is_exclusive).toBe(false)

          const retrieved = await service.retrieveProductOption(
            exclusiveOption.id
          )
          expect(retrieved.is_exclusive).toBe(false)
        })
      })

      describe("createOptions", () => {
        it("should create a option successfully", async () => {
          const res = await service.createProductOptions([
            {
              title: "test",
              values: [],
            },
          ])

          const [productOption] = await service.listProductOptions(
            {
              title: "test",
            },
            {
              select: ["id", "title", "products.id"],
              relations: ["products"],
            }
          )

          expect(productOption).toEqual(
            expect.objectContaining({
              title: "test",
              products: [],
            })
          )
        })
      })

      describe("removeProductOptionFromProduct", () => {
        it("should unlink an option linked with a subset of its values when given the same pair", async () => {
          const [sharedOption] = await service.createProductOptions([
            {
              title: "shared option",
              is_exclusive: false,
              values: ["v1", "v2", "v3"],
            },
          ])

          const valueIds = sharedOption.values
            .filter((value) => value.value !== "v3")
            .map((value) => value.id)

          const pair = {
            product_id: productOne.id,
            product_option_id: sharedOption.id,
            product_option_value_ids: valueIds,
          }

          await service.addProductOptionToProduct([pair])

          let product = await service.retrieveProduct(productOne.id, {
            relations: ["options"],
          })
          expect(product.options.map((option) => option.id).sort()).toEqual(
            [optionOne.id, sharedOption.id].sort()
          )

          await service.removeProductOptionFromProduct([pair])

          product = await service.retrieveProduct(productOne.id, {
            relations: ["options"],
          })
          expect(product.options.map((option) => option.id)).toEqual([
            optionOne.id,
          ])
        })
      })

      describe("option and option value ordering", () => {
        const optionTitles = async (productId: string) => {
          const product = await service.retrieveProduct(productId, {
            relations: ["options"],
          })

          return product.options.map((option) => option.title)
        }

        const optionValues = async (productId: string, optionId: string) => {
          const product = await service.retrieveProduct(productId, {
            relations: ["options.values"],
          })

          return product.options
            .find((option) => option.id === optionId)!
            .values.map((value) => value.value)
        }

        it("should return a product's options in the order they were passed on creation", async () => {
          const [globalOption] = await service.createProductOptions([
            { title: "Material", is_exclusive: false, values: ["Cotton"] },
          ])

          const created = await service.createProducts({
            title: "ordered product",
            options: [
              { title: "Size", values: ["S", "M"] },
              { id: globalOption.id },
              { title: "Color", values: ["Red"] },
            ],
          })

          expect(created.options.map((option) => option.title)).toEqual([
            "Size",
            "Material",
            "Color",
          ])
          expect(await optionTitles(created.id)).toEqual([
            "Size",
            "Material",
            "Color",
          ])

          const [listed] = await service.listProducts(
            { id: created.id },
            { relations: ["options"] }
          )
          expect(listed.options.map((option) => option.title)).toEqual([
            "Size",
            "Material",
            "Color",
          ])
        })

        it("should append options linked later in the order they are passed", async () => {
          const [first, second] = await service.createProductOptions([
            { title: "first", is_exclusive: false, values: ["a"] },
            { title: "second", is_exclusive: false, values: ["b"] },
          ])

          await service.addProductOptionToProduct([
            { product_id: productOne.id, product_option_id: first.id },
            { product_id: productOne.id, product_option_id: second.id },
          ])

          expect(await optionTitles(productOne.id)).toEqual([
            "option 1",
            "first",
            "second",
          ])
        })

        it("should order a product's options as their ids are passed on update, without affecting other products", async () => {
          const [shared, added] = await service.createProductOptions([
            { title: "shared", is_exclusive: false, values: ["a"] },
            { title: "added", is_exclusive: false, values: ["b"] },
          ])

          await service.addProductOptionToProduct([
            { product_id: productOne.id, product_option_id: shared.id },
            { product_id: productTwo.id, product_option_id: shared.id },
          ])

          await service.updateProducts(productOne.id, {
            option_ids: [shared.id, added.id, optionOne.id],
          })

          expect(await optionTitles(productOne.id)).toEqual([
            "shared",
            "added",
            "option 1",
          ])
          expect(await optionTitles(productTwo.id)).toEqual([
            "option 2",
            "shared",
          ])
        })

        it("should return option values sorted by rank with unranked values last", async () => {
          const [option] = await service.createProductOptions([
            {
              title: "Size",
              is_exclusive: false,
              values: ["L", "S", "XL", "M"],
              ranks: { S: 1, M: 2, L: 3 },
            },
          ])

          await service.addProductOptionToProduct({
            product_id: productOne.id,
            product_option_id: option.id,
          })

          expect(await optionValues(productOne.id, option.id)).toEqual([
            "S",
            "M",
            "L",
            "XL",
          ])
        })

        it("should rank the values of an exclusive option through its product", async () => {
          const created = await service.createProducts({
            title: "ordered product",
            options: [{ title: "Size", values: ["L", "S", "M"] }],
          })
          const optionId = created.options[0].id

          await service.updateProductOptionValuesOnProduct({
            product_id: created.id,
            product_option_id: optionId,
            ranks: { S: 1, M: 2, L: 3 },
          })

          expect(await optionValues(created.id, optionId)).toEqual([
            "S",
            "M",
            "L",
          ])
        })

        it("should throw when ranking the values of a global option through a product", async () => {
          const [shared] = await service.createProductOptions([
            {
              title: "shared",
              is_exclusive: false,
              values: ["a", "b"],
              ranks: { a: 1, b: 2 },
            },
          ])

          await service.addProductOptionToProduct({
            product_id: productOne.id,
            product_option_id: shared.id,
          })

          const error = await service
            .updateProductOptionValuesOnProduct({
              product_id: productOne.id,
              product_option_id: shared.id,
              ranks: { a: 2, b: 1 },
            })
            .catch((e) => e)

          expect(error.message).toEqual(
            `The values of global product options can only be ranked by updating the option itself: [${shared.id}]`
          )
          expect(await optionValues(productOne.id, shared.id)).toEqual([
            "a",
            "b",
          ])
        })
      })
    })
  },
})
