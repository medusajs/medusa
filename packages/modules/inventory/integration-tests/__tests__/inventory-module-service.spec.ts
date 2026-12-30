import { IInventoryService, InventoryItemDTO, ReservationItemDTO } from "@medusajs/framework/types"
import {
  BigNumber,
  CommonEvents,
  composeMessage,
  InventoryEvents,
  Module,
  Modules,
} from "@medusajs/framework/utils"
import {
  MockEventBusService,
  moduleIntegrationTestRunner,
} from "@medusajs/test-utils"
import { InventoryModuleService } from "../../src/services"

jest.setTimeout(100000)

moduleIntegrationTestRunner<IInventoryService>({
  moduleName: Modules.INVENTORY,
  injectedDependencies: {
    [Modules.EVENT_BUS]: new MockEventBusService(),
  },
  testSuite: ({ MikroOrmWrapper, service }) => {
    describe("Inventory Module Service", () => {
      it(`should export the appropriate linkable configuration`, () => {
        const linkable = Module(Modules.INVENTORY, {
          service: InventoryModuleService,
        }).linkable

        expect(Object.keys(linkable)).toEqual([
          "inventoryItem",
          "inventoryLevel",
          "reservationItem",
        ])

        Object.keys(linkable).forEach((key) => {
          delete linkable[key].toJSON
        })

        expect(linkable).toEqual({
          inventoryItem: {
            id: {
              field: "inventoryItem",
              entity: "InventoryItem",
              linkable: "inventory_item_id",
              primaryKey: "id",
              serviceName: "inventory",
            },
          },
          inventoryLevel: {
            id: {
              field: "inventoryLevel",
              entity: "InventoryLevel",
              linkable: "inventory_level_id",
              primaryKey: "id",
              serviceName: "inventory",
            },
          },
          reservationItem: {
            id: {
              field: "reservationItem",
              entity: "ReservationItem",
              linkable: "reservation_item_id",
              primaryKey: "id",
              serviceName: "inventory",
            },
          },
        })
      })

      describe("create", () => {
        it("should create an inventory item", async () => {
          const data = { sku: "test-sku", origin_country: "test-country" }
          const inventoryItem = await service.createInventoryItems(data)

          expect(inventoryItem).toEqual(
            expect.objectContaining({ id: expect.any(String), ...data })
          )
        })

        it("should create inventory items from array", async () => {
          const data = [
            { sku: "test-sku", origin_country: "test-country" },
            { sku: "test-sku-1", origin_country: "test-country-1" },
          ]
          const inventoryItems = await service.createInventoryItems(data)

          expect(inventoryItems).toEqual([
            expect.objectContaining({ id: expect.any(String), ...data[0] }),
            expect.objectContaining({ id: expect.any(String), ...data[1] }),
          ])
        })
      })

      describe("createReservationItem", () => {
        let inventoryItem: InventoryItemDTO
        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 2,
            },
          ])
        })

        it("should create a reservationItem", async () => {
          const data = {
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 2,
          }

          const reservationItem = await service.createReservationItems(data)

          expect(reservationItem).toEqual(
            expect.objectContaining({ id: expect.any(String), ...data })
          )
        })

        it("should create adjust reserved_quantity of inventory level after creation", async () => {
          await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 2,
          })

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(2)
        })

        it("should check inventory levels before creating reservation", async () => {
          const reserveMoreThanInStock = service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 3,
          })

          await expect(reserveMoreThanInStock).rejects.toThrow(
            `Not enough stock available for item ${inventoryItem.id} at location location-1`
          )

          let inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(0)

          await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            allow_backorder: true,
            quantity: 3,
          })

          inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(3)
        })

        it("should check the combined quantity of reservations for the same item and location", async () => {
          const reserveMoreThanInStock = service.createReservationItems([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
          ])

          await expect(reserveMoreThanInStock).rejects.toThrow(
            `Not enough stock available for item ${inventoryItem.id} at location location-1`
          )

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(0)
        })

        it("should create reservationItems from array", async () => {
          const data = [
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              allow_backorder: true,
              quantity: 3,
            },
          ]
          const reservationItems = await service.createReservationItems(data)

          expect(reservationItems).toEqual([
            expect.objectContaining({ id: expect.any(String), ...data[0] }),
            expect.objectContaining({ id: expect.any(String), ...data[1] }),
          ])
        })

        it("should fail to create a reservationItem for a non-existing location", async () => {
          const data = [
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-3",
              quantity: 2,
            },
          ]

          const err = await service
            .createReservationItems(data)
            .catch((error) => error)

          expect(err.message).toEqual(
            `Item ${inventoryItem.id} is not stocked at location location-3`
          )
        })
      })

      describe("createInventoryLevel", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })
        })

        it("should create an inventoryLevel", async () => {
          const data = {
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            stocked_quantity: 2,
          }

          const inventoryLevel = await service.createInventoryLevels(data)

          expect(inventoryLevel).toEqual(
            expect.objectContaining({ id: expect.any(String), ...data })
          )

          const getItems = await service.listInventoryItems(
            {},
            {
              select: [
                "id",
                "sku",
                "origin_country",
                "reserved_quantity",
                "stocked_quantity",
              ],
            }
          )

          expect(getItems).toEqual([
            {
              id: inventoryItem.id,
              sku: "test-sku",
              origin_country: "test-country",
              reserved_quantity: 0,
              stocked_quantity: 2,
            },
          ])
        })

        it("should support fractional quantities on levels, reservations and item rollups", async () => {
          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 49.5,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 48.75,
            },
          ])

          await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 0.25,
          })

          const getItems = await service.listInventoryItems(
            {},
            {
              select: ["id", "reserved_quantity", "stocked_quantity"],
            }
          )

          expect(getItems).toEqual([
            expect.objectContaining({
              id: inventoryItem.id,
              stocked_quantity: 98.25,
              reserved_quantity: 0.25,
            }),
          ])

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(0.25)
          expect(Number(inventoryLevel.available_quantity)).toEqual(49.25)
        })

        it("should create inventoryLevels from array", async () => {
          const data = [
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 3,
            },
          ]
          const inventoryLevels = await service.createInventoryLevels(data)

          expect(inventoryLevels).toEqual([
            expect.objectContaining({ id: expect.any(String), ...data[0] }),
            expect.objectContaining({ id: expect.any(String), ...data[1] }),
          ])
        })

        it("should not create with required quantity", async () => {
          const data = {
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            stocked_quantity: 2,
            reserved_quantity: 1000,
          }

          const inventoryLevel = await service.createInventoryLevels(data)

          expect(inventoryLevel).toEqual(
            expect.objectContaining({
              id: expect.any(String),
              ...data,
              reserved_quantity: 0,
            })
          )
        })
      })

      describe("update", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })
        })

        it("should update the inventory item", async () => {
          const update = {
            id: inventoryItem.id,
            sku: "updated-sku",
          }
          const updated = await service.updateInventoryItems(update)

          expect(updated).toEqual(expect.objectContaining(update))
        })

        it("should update multiple inventory items", async () => {
          const item2 = await service.createInventoryItems({
            sku: "test-sku-1",
          })

          const updates = [
            {
              id: inventoryItem.id,
              sku: "updated-sku",
            },
            {
              id: item2.id,
              sku: "updated-sku-2",
            },
          ]
          const updated = await service.updateInventoryItems(updates)

          expect(updated).toEqual([
            expect.objectContaining(updates[0]),
            expect.objectContaining(updates[1]),
          ])
        })
      })

      describe("updateInventoryLevels", () => {
        let inventoryLevel
        let inventoryItem

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          const data = {
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            stocked_quantity: 2,
          }

          inventoryLevel = await service.createInventoryLevels(data)
        })

        it("should update inventory level", async () => {
          const updatedLevel = await service.updateInventoryLevels({
            location_id: "location-1",
            inventory_item_id: inventoryItem.id,
            incoming_quantity: 4,
          })

          expect(updatedLevel.incoming_quantity).toEqual(4)
        })

        it("should fail to update inventory level for item in location that isn't stocked", async () => {
          const error = await service
            .updateInventoryLevels({
              inventory_item_id: inventoryItem.id,
              location_id: "does-not-exist",
              stocked_quantity: 10,
            })
            .catch((error) => error)

          expect(error.message).toEqual(
            `Item ${inventoryItem.id} is not stocked at location does-not-exist`
          )
        })
      })

      describe("updateReservationItems", () => {
        let reservationItem
        let inventoryItem

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 10,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 10,
            },
          ])

          reservationItem = await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 3,
          })
        })

        it("should update a reservationItem", async () => {
          const eventBusSpy = jest.spyOn(MockEventBusService.prototype, "emit")

          const update = {
            id: reservationItem.id,
            quantity: 1,
          }

          const updated = await service.updateReservationItems(update)

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              reservationItem.inventory_item_id,
              "location-1"
            )

          expect(updated).toEqual(expect.objectContaining(update))

          expect(eventBusSpy).toHaveBeenCalledTimes(1)
          expect(eventBusSpy.mock.calls[0][0]).toHaveLength(2)
          expect(eventBusSpy).toHaveBeenNthCalledWith(
            1,
            expect.arrayContaining([
              composeMessage(InventoryEvents.RESERVATION_ITEM_UPDATED, {
                data: { id: reservationItem.id },
                object: "reservation_item",
                source: Modules.INVENTORY,
                action: CommonEvents.UPDATED,
              }),
              composeMessage(InventoryEvents.INVENTORY_LEVEL_UPDATED, {
                data: { id: inventoryLevel.id },
                object: "inventory_level",
                source: Modules.INVENTORY,
                action: CommonEvents.UPDATED,
              }),
            ]),
            {
              internal: true,
            }
          )

          const update2 = {
            id: reservationItem.id,
            quantity: 10,
          }

          eventBusSpy.mockClear()

          const updated2 = await service.updateReservationItems(update2)

          expect(updated2).toEqual(expect.objectContaining(update2))

          expect(eventBusSpy).toHaveBeenCalledTimes(1)
          expect(eventBusSpy.mock.calls[0][0]).toHaveLength(2)
          expect(eventBusSpy).toHaveBeenNthCalledWith(
            1,
            expect.arrayContaining([
              composeMessage(InventoryEvents.RESERVATION_ITEM_UPDATED, {
                data: { id: reservationItem.id },
                object: "reservation_item",
                source: Modules.INVENTORY,
                action: CommonEvents.UPDATED,
              }),
              composeMessage(InventoryEvents.INVENTORY_LEVEL_UPDATED, {
                data: { id: inventoryLevel.id },
                object: "inventory_level",
                source: Modules.INVENTORY,
                action: CommonEvents.UPDATED,
              }),
            ]),
            {
              internal: true,
            }
          )
        })

        it("should adjust reserved_quantity of inventory level after updates increasing reserved quantity", async () => {
          const update = {
            id: reservationItem.id,
            quantity: 7,
          }

          await service.updateReservationItems(update)

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              reservationItem.inventory_item_id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(update.quantity)
        })

        it("should adjust reserved_quantity of inventory level after updates decreasing reserved quantity", async () => {
          const update = {
            id: reservationItem.id,
            quantity: 2,
          }

          await service.updateReservationItems(update)

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              reservationItem.inventory_item_id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(update.quantity)
        })

        it("should move reserved_quantity from the old location to the new location when the location changes", async () => {
          await service.updateReservationItems({
            id: reservationItem.id,
            location_id: "location-2",
          })

          const [oldLevel, newLevel] = await Promise.all([
            service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            ),
            service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-2"
            ),
          ])

          expect(oldLevel.reserved_quantity).toEqual(0)
          expect(Number(oldLevel.available_quantity)).toEqual(10)
          expect(newLevel.reserved_quantity).toEqual(3)
        })

        it("should move reserved_quantity to the new location with the updated quantity when both location and quantity change", async () => {
          await service.updateReservationItems({
            id: reservationItem.id,
            location_id: "location-2",
            quantity: 5,
          })

          const [oldLevel, newLevel] = await Promise.all([
            service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            ),
            service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-2"
            ),
          ])

          expect(oldLevel.reserved_quantity).toEqual(0)
          expect(newLevel.reserved_quantity).toEqual(5)
        })

        it("should throw error when increasing reserved quantity beyond availability", async () => {
          const update = {
            id: reservationItem.id,
            quantity: 11,
          }

          const error = await service
            .updateReservationItems(update)
            .catch((e) => e)

          expect(error.message).toEqual(
            `Not enough stock available for item ${inventoryItem.id} at location location-1`
          )
        })
        it("should check the combined quantity increase of updates for the same item and location", async () => {
          const otherReservationItem = await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 1,
          })

          const error = await service
            .updateReservationItems([
              { id: reservationItem.id, quantity: 7 },
              { id: otherReservationItem.id, quantity: 5 },
            ])
            .catch((e) => e)

          expect(error.message).toEqual(
            `Not enough stock available for item ${inventoryItem.id} at location location-1`
          )

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel.reserved_quantity).toEqual(4)
        })
      })

      describe("deleteReservationItems", () => {
        let inventoryItem: InventoryItemDTO
        let reservationItems: ReservationItemDTO[]

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 2,
            },
          ])

          reservationItems = await service.createReservationItems([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              quantity: 2,
            },
          ])
        })

        it("should delete reservation items by id", async () => {
          const reservationItemsPreDeleted = await service.listReservationItems(
            {
              id: reservationItems.map((item) => item.id),
            }
          )

          expect(reservationItemsPreDeleted).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                inventory_item_id: inventoryItem.id,
                location_id: "location-1",
                quantity: 2,
              }),
              expect.objectContaining({
                inventory_item_id: inventoryItem.id,
                location_id: "location-2",
                quantity: 2,
              }),
            ])
          )
          expect(reservationItemsPreDeleted).toHaveLength(2)

          await service.deleteReservationItems(
            reservationItems.map((item) => item.id)
          )

          const reservationItemsPostDeleted =
            await service.listReservationItems({
              id: reservationItems.map((item) => item.id),
            })

          expect(reservationItemsPostDeleted).toEqual([])
        })

        it("should adjust inventory levels accordingly when removing reservations by id", async () => {
          const reservationItem = (await service.listReservationItems({ location_id: "location-1"}))[0]
          
          const inventoryLevelBefore =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevelBefore).toEqual(
            expect.objectContaining({ reserved_quantity: 2 })
          )

          await service.deleteReservationItems(reservationItem.id)

          const inventoryLevelAfter =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevelAfter).toEqual(
            expect.objectContaining({ reserved_quantity: 0 })
          )
        })

        it("should only adjust inventory levels for reservations that were deleted when restoring", async () => {
          const [deleted, live] = reservationItems

          await service.softDeleteReservationItems([deleted.id])

          await service.restoreReservationItems([deleted.id, live.id])
          await service.restoreReservationItems([deleted.id, live.id])

          const levels = await service.listInventoryLevels({
            inventory_item_id: inventoryItem.id,
          })

          expect(levels).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                location_id: "location-1",
                reserved_quantity: 2,
              }),
              expect.objectContaining({
                location_id: "location-2",
                reserved_quantity: 2,
              }),
            ])
          )
        })
      })

      describe("deleteReservationItemsByLineItem", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 6,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 2,
            },
          ])

          await service.createReservationItems([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            },
          ])
        })

        it("should delete reseravation items by line item and restore them", async () => {
          const reservationsPreDeleted = await service.listReservationItems({
            line_item_id: "line-item-id",
          })

          expect(reservationsPreDeleted).toEqual([
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            }),
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            }),
          ])

          await service.deleteReservationItemsByLineItem("line-item-id")

          const reservationsPostDeleted = await service.listReservationItems({
            line_item_id: "line-item-id",
          })

          expect(reservationsPostDeleted).toEqual([])

          await service.restoreReservationItemsByLineItem("line-item-id")

          const reservationsPostRestored = await service.listReservationItems({
            line_item_id: "line-item-id",
          })

          expect(reservationsPostRestored).toEqual([
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            }),
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            }),
          ])
        })

        it("should adjust inventory levels accordingly when removing reservations by line item", async () => {
          const inventoryLevelBefore =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevelBefore).toEqual(
            expect.objectContaining({ reserved_quantity: 6 })
          )

          await service.deleteReservationItemsByLineItem("line-item-id")

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel).toEqual(
            expect.objectContaining({ reserved_quantity: 2 })
          )
        })

        it("should not adjust inventory levels when restoring reservations by line item that are not deleted", async () => {
          await service.restoreReservationItemsByLineItem("line-item-id")

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel).toEqual(
            expect.objectContaining({ reserved_quantity: 6 })
          )
        })
      })

      describe("deleteReservationItemByLocationId", () => {
        let inventoryItem: InventoryItemDTO
        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 2,
            },
          ])

          await service.createReservationItems([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              quantity: 2,
              line_item_id: "line-item-id",
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              quantity: 2,
              line_item_id: "line-item-id",
            },
          ])
        })

        it("deleted reservation items by line item", async () => {
          const reservationsPreDeleted = await service.listReservationItems({
            location_id: "location-1",
          })

          expect(reservationsPreDeleted).toEqual([
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
            }),
            expect.objectContaining({
              location_id: "location-1",
              quantity: 2,
            }),
          ])

          await service.deleteReservationItemByLocationId("location-1")

          const reservationsPostDeleted = await service.listReservationItems({
            location_id: "location-1",
          })

          expect(reservationsPostDeleted).toEqual([])
        })

        it("should adjust inventory levels accordingly when removing reservations by line item", async () => {
          const inventoryLevelPreDelete =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevelPreDelete).toEqual(
            expect.objectContaining({ reserved_quantity: 4 })
          )

          await service.deleteReservationItemByLocationId("location-1")

          const inventoryLevel =
            await service.retrieveInventoryLevelByItemAndLocation(
              inventoryItem.id,
              "location-1"
            )

          expect(inventoryLevel).toEqual(
            expect.objectContaining({ reserved_quantity: 0 })
          )
        })
      })

      describe("deleteInventoryItemLevelByLocationId", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 2,
            },
          ])

          await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 1,
          })
        })

        it("should remove inventory levels with given location id", async () => {
          const inventoryLevelsPreDeletion = await service.listInventoryLevels(
            {}
          )

          expect(inventoryLevelsPreDeletion).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                stocked_quantity: 2,
                location_id: "location-1",
                reserved_quantity: 1,
              }),
              expect.objectContaining({
                stocked_quantity: 2,
                location_id: "location-2",
              }),
            ])
          )

          await service.deleteInventoryItemLevelByLocationId("location-1")

          const inventoryLevelsPostDeletion = await service.listInventoryLevels(
            {}
          )

          expect(inventoryLevelsPostDeletion).toEqual([
            expect.objectContaining({
              stocked_quantity: 2,
              location_id: "location-2",
            }),
          ])
        })
      })

      describe("deleteInventoryLevel", () => {
        let inventoryItem: InventoryItemDTO
        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
          ])
        })

        it("should remove inventory levels with given location id", async () => {
          const inventoryLevelsPreDeletion = await service.listInventoryLevels(
            {}
          )

          expect(inventoryLevelsPreDeletion).toEqual([
            expect.objectContaining({
              stocked_quantity: 2,
              location_id: "location-1",
            }),
          ])

          await service.deleteInventoryLevel(inventoryItem.id, "location-1")

          const inventoryLevelsPostDeletion = await service.listInventoryLevels(
            {}
          )

          expect(inventoryLevelsPostDeletion).toEqual([])
        })
      })

      describe("adjustInventory", () => {
        let inventoryItem: InventoryItemDTO
        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
          ])
        })

        it("should updated inventory level stocked_quantity by quantity", async () => {
          const updatedLevel = await service.adjustInventory(
            inventoryItem.id,
            "location-1",
            2
          )
          expect(updatedLevel.stocked_quantity).toEqual(4)
        })

        it("should updated inventory level stocked_quantity by negative quantity", async () => {
          const updatedLevel = await service.adjustInventory(
            inventoryItem.id,
            "location-1",
            -1
          )
          expect(updatedLevel.stocked_quantity).toEqual(1!)
        })

        it("should apply every adjustment when adjusting the same level concurrently", async () => {
          await Promise.all(
            Array.from({ length: 10 }, (_, i) =>
              service.adjustInventory(
                inventoryItem.id,
                "location-1",
                i % 2 === 0 ? 3 : -1
              )
            )
          )

          const level = await service.retrieveInventoryLevelByItemAndLocation(
            inventoryItem.id,
            "location-1"
          )
          expect(level.stocked_quantity).toEqual(12)
        })

        it("should fail instead of waiting indefinitely when the level is locked", async () => {
          await MikroOrmWrapper.forkManager().transactional(async (manager) => {
            await manager.execute(
              "SELECT id FROM inventory_level WHERE inventory_item_id = ? FOR UPDATE",
              [inventoryItem.id]
            )

            await expect(
              service.adjustInventory(inventoryItem.id, "location-1", 1)
            ).rejects.toThrow("lock timeout")
          })

          const level = await service.retrieveInventoryLevelByItemAndLocation(
            inventoryItem.id,
            "location-1"
          )
          expect(level.stocked_quantity).toEqual(2)
        })

        describe("with multiple levels", () => {
          const adjust = (...adjustments: [string, number][]) =>
            service.adjustInventory(
              adjustments.map(([locationId, adjustment]) => ({
                inventoryItemId: inventoryItem.id,
                locationId,
                adjustment,
              }))
            )

          const stockedQuantities = async () =>
            (
              await service.listInventoryLevels(
                { inventory_item_id: inventoryItem.id },
                { order: { location_id: "ASC" } }
              )
            ).map((level) => level.stocked_quantity)

          beforeEach(async () => {
            await service.createInventoryLevels([
              {
                inventory_item_id: inventoryItem.id,
                location_id: "location-2",
                stocked_quantity: 5,
              },
            ])
          })

          it("should not adjust any level when one of them is locked", async () => {
            await MikroOrmWrapper.forkManager().transactional(
              async (manager) => {
                await manager.execute(
                  "SELECT id FROM inventory_level WHERE inventory_item_id = ? AND location_id = 'location-2' FOR UPDATE",
                  [inventoryItem.id]
                )

                await expect(
                  adjust(["location-1", -1], ["location-2", -1])
                ).rejects.toThrow("lock timeout")
              }
            )

            expect(await stockedQuantities()).toEqual([2, 5])
          })

          it("should return the levels in the order they were passed", async () => {
            const levels = await adjust(["location-2", 1], ["location-1", 1])

            expect(
              levels.map((l) => [l.location_id, l.stocked_quantity])
            ).toEqual([
              ["location-2", 6],
              ["location-1", 3],
            ])
          })

          it("should apply every adjustment to a level passed more than once", async () => {
            await adjust(
              ["location-1", 1],
              ["location-2", 1],
              ["location-1", 2]
            )

            expect(await stockedQuantities()).toEqual([5, 6])
          })

          it("should not deadlock when levels are adjusted in opposite orders", async () => {
            await Promise.all(
              Array.from({ length: 10 }, (_, i) =>
                i % 2 === 0
                  ? adjust(["location-1", 1], ["location-2", 1])
                  : adjust(["location-2", 1], ["location-1", 1])
              )
            )

            expect(await stockedQuantities()).toEqual([12, 15])
          })
        })
      })

      describe("retrieveInventoryLevelByItemAndLocation", () => {
        let inventoryItem: InventoryItemDTO
        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })
          const inventoryItem1 = await service.createInventoryItems({
            sku: "test-sku-1",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 3,
            },
            {
              inventory_item_id: inventoryItem1.id,
              location_id: "location-1",
              stocked_quantity: 3,
            },
          ])
        })

        it("should retrieve inventory level with provided location_id and inventory_item", async () => {
          const level = await service.retrieveInventoryLevelByItemAndLocation(
            inventoryItem.id,
            "location-1"
          )
          expect(level.stocked_quantity).toEqual(2)
        })
      })

      describe("retrieveAvailableQuantity", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })
          const inventoryItem1 = await service.createInventoryItems({
            sku: "test-sku-1",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem1.id,
              location_id: "location-1",
              stocked_quantity: 3,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-3",
              stocked_quantity: 3,
            },
          ])

          await service.createReservationItems({
            line_item_id: "test",
            inventory_item_id: inventoryItem.id,
            location_id: "location-2",
            quantity: 2,
          })
        })

        it("should calculate current stocked quantity across locations", async () => {
          const level = await service.retrieveAvailableQuantity(
            inventoryItem.id,
            ["location-1", "location-2"]
          )

          expect(level).toEqual(new BigNumber(6))
        })
      })

      describe("retrieveStockedQuantity", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          const inventoryItem1 = await service.createInventoryItems({
            sku: "test-sku-1",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem1.id,
              location_id: "location-1",
              stocked_quantity: 3,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-3",
              stocked_quantity: 3,
            },
          ])
        })

        it("should retrieve stocked location", async () => {
          const stockedQuantity = await service.retrieveStockedQuantity(
            inventoryItem.id,
            ["location-1", "location-2"]
          )

          expect(stockedQuantity.valueOf()).toEqual(8)
        })
      })

      describe("retrieveReservedQuantity", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          const inventoryItem1 = await service.createInventoryItems({
            sku: "test-sku-1",
            origin_country: "test-country",
          })

          await service.createInventoryLevels([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-1",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              stocked_quantity: 4,
            },
            {
              inventory_item_id: inventoryItem1.id,
              location_id: "location-1",
              stocked_quantity: 3,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-3",
              stocked_quantity: 3,
            },
          ])

          await service.createReservationItems([
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-2",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem1.id,
              location_id: "location-1",
              quantity: 2,
            },
            {
              inventory_item_id: inventoryItem.id,
              location_id: "location-3",
              quantity: 2,
            },
          ])
        })

        it("retrieves reserved quantity", async () => {
          const reservedQuantity = (await service.retrieveReservedQuantity(
            inventoryItem.id,
            ["location-1", "location-2"]
          )) as any

          expect(reservedQuantity + 0).toEqual(2)
        })
      })

      describe("confirmInventory", () => {
        let inventoryItem: InventoryItemDTO

        beforeEach(async () => {
          inventoryItem = await service.createInventoryItems({
            sku: "test-sku",
            origin_country: "test-country",
          })

          await service.createInventoryLevels({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            stocked_quantity: 4,
          })

          await service.createReservationItems({
            inventory_item_id: inventoryItem.id,
            location_id: "location-1",
            quantity: 2,
          })
        })

        it("should return true if quantity is less than or equal to available quantity", async () => {
          const reservedQuantity = await service.confirmInventory(
            inventoryItem.id,
            ["location-1"],
            2
          )

          expect(reservedQuantity).toBeTruthy()
        })

        it("should return false if quantity is more than available quantity", async () => {
          const reservedQuantity = await service.confirmInventory(
            inventoryItem.id,
            ["location-1"],
            3
          )

          expect(reservedQuantity).toBeFalsy()
        })
      })
    })
  },
})
