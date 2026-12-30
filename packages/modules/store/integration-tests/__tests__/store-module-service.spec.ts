import { IStoreModuleService } from "@medusajs/framework/types"
import { Module, Modules } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { StoreModuleService } from "@services"
import { createStoreFixture } from "../__fixtures__"

jest.setTimeout(100000)

moduleIntegrationTestRunner<IStoreModuleService>({
  moduleName: Modules.STORE,
  testSuite: ({ service }) => {
    describe("Store Module Service", () => {
      it(`should export the appropriate linkable configuration`, () => {
        const linkable = Module(Modules.STORE, {
          service: StoreModuleService,
        }).linkable

        expect(Object.keys(linkable)).toEqual([
          "store",
          "storeCurrency",
          "storeLocale",
        ])

        Object.keys(linkable).forEach((key) => {
          delete linkable[key].toJSON
        })

        expect(linkable).toEqual({
          store: {
            id: {
              linkable: "store_id",
              entity: "Store",
              primaryKey: "id",
              serviceName: "store",
              field: "store",
            },
          },
          storeCurrency: {
            id: {
              linkable: "store_currency_id",
              entity: "StoreCurrency",
              primaryKey: "id",
              serviceName: "store",
              field: "storeCurrency",
            },
          },
          storeLocale: {
            id: {
              linkable: "store_locale_id",
              entity: "StoreLocale",
              primaryKey: "id",
              serviceName: "store",
              field: "storeLocale",
            },
          },
        })
      })

      describe("creating a store", () => {
        it("should get created successfully", async function () {
          const store = await service.createStores(createStoreFixture)

          expect(store).toEqual(
            expect.objectContaining({
              name: "Test store",
              supported_currencies: expect.arrayContaining([
                expect.objectContaining({ currency_code: "eur" }),
                expect.objectContaining({ currency_code: "usd" }),
              ]),
              supported_locales: expect.arrayContaining([
                expect.objectContaining({ locale_code: "fr-FR" }),
                expect.objectContaining({ locale_code: "en-US" }),
              ]),
              default_sales_channel_id: "test-sales-channel",
              default_region_id: "test-region",
              metadata: {
                test: "test",
              },
            })
          )
        })

        it("should fail to get created if there is no default currency", async function () {
          const err = await service
            .createStores({
              ...createStoreFixture,
              supported_currencies: [{ currency_code: "usd" }],
            })
            .catch((err) => err.message)

          expect(err).toEqual(
            "There should be a default currency set for the store"
          )
        })
      })

      describe("upserting a store", () => {
        it("should get created if it does not exist", async function () {
          const store = await service.upsertStores(createStoreFixture)

          expect(store).toEqual(
            expect.objectContaining({
              name: "Test store",
              default_sales_channel_id: "test-sales-channel",
              default_region_id: "test-region",
              metadata: {
                test: "test",
              },
            })
          )
        })

        it("should get created if it does not exist", async function () {
          const createdStore = await service.upsertStores(createStoreFixture)
          const upsertedStore = await service.upsertStores({
            name: "Upserted store",
          })

          expect(upsertedStore).toEqual(
            expect.objectContaining({
              name: "Upserted store",
            })
          )
          expect(upsertedStore.id).not.toEqual(createdStore.id)
        })
      })

      describe("updating a store", () => {
        it("should update the name successfully", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updatedStore = await service.updateStores(createdStore.id, {
            name: "Updated store",
          })
          expect(updatedStore.name).toEqual("Updated store")
        })

        it("should fail updating currencies without a default one", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updateErr = await service
            .updateStores(createdStore.id, {
              supported_currencies: [{ currency_code: "usd" }],
            })
            .catch((err) => err.message)

          expect(updateErr).toEqual(
            "There should be a default currency set for the store"
          )
        })

        it("should fail updating currencies where a duplicate currency code exists", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updateErr = await service
            .updateStores(createdStore.id, {
              supported_currencies: [
                { currency_code: "usd" },
                { currency_code: "usd" },
              ],
            })
            .catch((err) => err.message)

          expect(updateErr).toEqual("Duplicate currency codes: usd")
        })

        it("should fail updating locales where a duplicate locale code exists", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updateErr = await service
            .updateStores(createdStore.id, {
              supported_locales: [
                { locale_code: "en-US" },
                { locale_code: "en-US" },
              ],
            })
            .catch((err) => err.message)

          expect(updateErr).toEqual("Duplicate locale codes: en-US")
        })

        it("should fail updating currencies where there is more than 1 default currency", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updateErr = await service
            .updateStores(createdStore.id, {
              supported_currencies: [
                { currency_code: "usd", is_default: true },
                { currency_code: "eur", is_default: true },
              ],
            })
            .catch((err) => err.message)

          expect(updateErr).toEqual("Only one default currency is allowed")
        })

        it("should update a store passed as a single object", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updatedStore = await service.updateStores({
            id: createdStore.id,
            name: "Updated store",
            metadata: { key: "value" },
          })

          expect(updatedStore).toEqual(
            expect.objectContaining({
              id: createdStore.id,
              name: "Updated store",
            })
          )

          const store = await service.retrieveStore(createdStore.id)
          expect(store.name).toEqual("Updated store")
          expect(store.metadata).toEqual(
            expect.objectContaining({ key: "value" })
          )
        })

        it("should update stores passed as an array of objects", async function () {
          const [first, second] = await service.createStores([
            createStoreFixture,
            createStoreFixture,
          ])
          const updatedStores = await service.updateStores([
            { id: first.id, name: "First" },
            { id: second.id, name: "Second" },
          ])

          expect(updatedStores).toHaveLength(2)
          expect((await service.retrieveStore(first.id)).name).toEqual("First")
          expect((await service.retrieveStore(second.id)).name).toEqual(
            "Second"
          )
        })

        it("should update stores passed as a selector and data object", async function () {
          const [first, second] = await service.createStores([
            { ...createStoreFixture, name: "First" },
            { ...createStoreFixture, name: "Second" },
          ])
          const updatedStores = await service.updateStores({
            selector: { name: "First" },
            data: { name: "Updated" },
          })

          expect(updatedStores.map(({ id }) => id)).toEqual([first.id])
          expect((await service.retrieveStore(first.id)).name).toEqual(
            "Updated"
          )
          expect((await service.retrieveStore(second.id)).name).toEqual(
            "Second"
          )
        })

        it("should update stores passed as an array of selector and data objects", async function () {
          const [first, second] = await service.createStores([
            { ...createStoreFixture, name: "First" },
            { ...createStoreFixture, name: "Second" },
          ])
          await service.updateStores([
            { selector: { name: "First" }, data: { name: "Updated first" } },
            { selector: { id: second.id }, data: { name: "Updated second" } },
          ])

          expect((await service.retrieveStore(first.id)).name).toEqual(
            "Updated first"
          )
          expect((await service.retrieveStore(second.id)).name).toEqual(
            "Updated second"
          )
        })

        it("should keep updating stores passed as a selector and data arguments", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updatedStores = await service.updateStores(
            { id: createdStore.id },
            { name: "Updated store" }
          )

          expect(updatedStores).toEqual([
            expect.objectContaining({
              id: createdStore.id,
              name: "Updated store",
            }),
          ])
        })

        it("should not update stores when the data argument is undefined", async function () {
          const createdStore = await service.createStores(createStoreFixture)
          const updatedStores = await service.updateStores(
            { id: createdStore.id },
            undefined as any
          )

          expect(updatedStores).toHaveLength(1)
          expect((await service.retrieveStore(createdStore.id)).name).toEqual(
            createdStore.name
          )
        })

        it("should not update any store when the selector is undefined", async function () {
          await service.createStores([createStoreFixture, createStoreFixture])
          const update = {
            selector: undefined as any,
            data: { name: "Updated store" },
          }

          await expect(service.updateStores(update)).rejects.toThrow("selector")
          await expect(service.updateStores([update])).rejects.toThrow(
            "selector"
          )

          const stores = await service.listStores()
          expect(stores.map(({ name }) => name)).toEqual([
            createStoreFixture.name,
            createStoreFixture.name,
          ])
        })

        it("should update all stores when the selector is empty", async function () {
          await service.createStores([createStoreFixture, createStoreFixture])
          const updatedStores = await service.updateStores({
            selector: {},
            data: { name: "Updated store" },
          })

          expect(updatedStores.map(({ name }) => name)).toEqual([
            "Updated store",
            "Updated store",
          ])
        })

        it("should fail updating an array of objects without an id", async function () {
          await expect(
            service.updateStores([{ name: "Updated store" } as any])
          ).rejects.toThrow("id")
        })

        it("should roll back object updates with the shared transaction", async function () {
          const createdStore = await service.createStores(createStoreFixture)

          await expect(
            (service as any).baseRepository_.transaction(
              async (transactionManager) => {
                await service.updateStores(
                  { id: createdStore.id, name: "Rolled back" },
                  { transactionManager }
                )
                await service.updateStores(
                  [{ id: createdStore.id, metadata: { rolled: "back" } }],
                  { transactionManager }
                )
                throw new Error("rollback")
              }
            )
          ).rejects.toThrow("rollback")

          const store = await service.retrieveStore(createdStore.id)
          expect(store.name).toEqual(createdStore.name)
          expect(store.metadata).toEqual(createdStore.metadata)
        })
      })

      describe("deleting a store", () => {
        it("should successfully delete existing stores", async function () {
          const createdStore = await service.createStores([
            createStoreFixture,
            createStoreFixture,
          ])

          await service.deleteStores([createdStore[0].id, createdStore[1].id])

          const storeInDatabase = await service.listStores()
          expect(storeInDatabase).toHaveLength(0)
        })
      })

      describe("retrieving a store", () => {
        it("should successfully return all existing stores", async function () {
          await service.createStores([
            createStoreFixture,
            { ...createStoreFixture, name: "Another store" },
          ])

          const storesInDatabase = await service.listStores()
          expect(storesInDatabase).toHaveLength(2)
          expect(storesInDatabase.map((s) => s.name)).toEqual(
            expect.arrayContaining(["Test store", "Another store"])
          )
        })
      })
    })
  },
})
