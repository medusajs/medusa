import type { ConfirmVariantInventoryWorkflowInputDTO } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  getPreferredLocationIdsByVariant,
  prepareConfirmInventoryInput,
} from "../prepare-confirm-inventory-input"

describe("prepareConfirmInventoryInput", () => {
  it("should use the quantity from the itemsToUpdate", () => {
    const input: ConfirmVariantInventoryWorkflowInputDTO = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 3,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
      ],
      itemsToUpdate: [
        {
          variant_id: "pv_1",
          quantity: 2,
        },
      ],
    }

    const output = prepareConfirmInventoryInput({ input })

    expect(output).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 3,
          quantity: 2, // overrides the quantity from the items array
          allow_backorder: false,
          location_ids: ["sl_1"],
        },
      ],
    })
  })

  it("should only return variants with manage_inventory set to true", () => {
    const input: ConfirmVariantInventoryWorkflowInputDTO = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "pv_2",
          manage_inventory: false,
          inventory_items: [], // not managed variant doesn't have inventory
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
        {
          variant_id: "pv_2",
          quantity: 1,
          id: "item_2",
        },
      ],
    }

    const output = prepareConfirmInventoryInput({ input })

    expect(output).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: false,
          location_ids: ["sl_1"],
        },
      ],
    })
  })

  it("should return all inventory items for a variant", () => {
    const input: ConfirmVariantInventoryWorkflowInputDTO = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
            {
              inventory_item_id: "ii_2",
              variant_id: "pv_1",
              required_quantity: 2,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
      ],
    }

    const output = prepareConfirmInventoryInput({ input })

    expect(output).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: false,
          location_ids: ["sl_1"],
        },
        {
          id: "item_1",
          inventory_item_id: "ii_2",
          required_quantity: 2,
          quantity: 1,
          allow_backorder: false,
          location_ids: ["sl_1"],
        },
      ],
    })
  })

  it("should throw an error if any variant has no stock locations linked to the sales channel", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "pv_2",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_2",
              variant_id: "pv_2",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_2" }], // Different sales channel
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
        {
          variant_id: "pv_2",
          quantity: 1,
          id: "item_2",
        },
      ],
    }

    expect(() => prepareConfirmInventoryInput({ input })).toThrow(MedusaError)
  })

  it("if allow_backorder is true, it should return normally even if there's no stock location for the sales channel", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          allow_backorder: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_2" }], // Different sales channel
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: true,
          location_ids: [], // TODO: what should this be?
        },
      ],
    })
  })

  it("if an item opts into allow_backorder, it should override a variant that doesn't allow backorder", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          allow_backorder: false,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 0, // out of stock
                    reserved_quantity: 0,
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
          allow_backorder: true,
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: true,
          location_ids: ["sl_1"],
        },
      ],
    })
  })

  it("if an item opts into allow_backorder, it should return normally even if there's no stock location for the sales channel", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          allow_backorder: false,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_2" }], // Different sales channel
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
          allow_backorder: true,
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: true,
          location_ids: [],
        },
      ],
    })
  })

  it("should return only stock locations with availability, if any", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 10, // 10 - 9 = 1 < 2: no availability
                    reserved_quantity: 9,
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 7, // 7 - 5 = 2 >= 2: availability
                    reserved_quantity: 5,
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 2,
          id: "item_1",
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 2,
          allow_backorder: false,
          location_ids: ["sl_2"], // Only includes location with available stock
        },
      ],
    })
  })

  it("should compute availability with fractional required quantities", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 0.25,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 0.5, // 0.5 - 0.25 = 0.25 < 0.5: no availability
                    reserved_quantity: 0.25,
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 98.25, // 98.25 - 0 = 98.25 >= 0.5: availability
                    reserved_quantity: 0,
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 2,
          id: "item_1",
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 0.25,
          quantity: 2,
          allow_backorder: false,
          location_ids: ["sl_2"],
        },
      ],
    })
  })

  it("should return all locations if none has availability", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 1,
                    reserved_quantity: 1, // 1 - 1 = 0 < 2: no availability
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 4,
                    reserved_quantity: 3, // 4 - 3 = 1 < 2: no availability
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 2,
          id: "item_1",
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 2,
          allow_backorder: false,
          location_ids: ["sl_1", "sl_2"], // Includes all locations since none has availability
        },
      ],
    })
  })

  it("should only return locations where the inventory item has a level when falling back (backorder item stocked at a different location than another item in the same channel)", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          allow_backorder: false,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 5,
                    reserved_quantity: 0, // available=5 >= 1
                    location_id: "sl_A",
                    stock_locations: [
                      {
                        id: "sl_A",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "pv_2",
          manage_inventory: true,
          allow_backorder: true,
          inventory_items: [
            {
              inventory_item_id: "ii_2",
              variant_id: "pv_2",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 6,
                    reserved_quantity: 19, // available=-13 < 1: no availability
                    location_id: "sl_B",
                    stock_locations: [
                      {
                        id: "sl_B",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
        {
          variant_id: "pv_2",
          quantity: 1,
          id: "item_2",
        },
      ],
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: false,
          location_ids: ["sl_A"], // has availability at sl_A
        },
        {
          id: "item_2",
          inventory_item_id: "ii_2",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: true,
          location_ids: ["sl_B"], // no availability, but only has a level at sl_B — must not pick sl_A
        },
      ],
    })
  })

  it("should throw an error if a variant's only stock location is linked to no sales channel", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    location_id: "sl_1",
                    stocked_quantity: 10,
                    reserved_quantity: 0,
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [], // linked to no sales channel
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 4,
          id: "item_1",
        },
      ],
    }

    expect(() => prepareConfirmInventoryInput({ input })).toThrow(
      `Sales channel sc_1 is not associated with any stock location for variant pv_1.`
    )
  })

  it("should not silently skip a variant whose only stock location is linked to no sales channel when another variant is confirmable", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    location_id: "sl_1",
                    stocked_quantity: 10,
                    reserved_quantity: 0,
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "pv_2",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_2",
              variant_id: "pv_2",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    location_id: "sl_2",
                    stocked_quantity: 10,
                    reserved_quantity: 0,
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [], // linked to no sales channel
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
        {
          variant_id: "pv_2",
          quantity: 4,
          id: "item_2",
        },
      ],
    }

    expect(() => prepareConfirmInventoryInput({ input })).toThrow(
      `Sales channel sc_1 is not associated with any stock location for variant pv_2.`
    )
  })

  it("should throw an error if any variant has no inventory items", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 3,
              inventory: [
                {
                  location_levels: {
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          id: "pv_2",
          manage_inventory: true,
          inventory_items: [], // No inventory items
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
        {
          variant_id: "pv_2",
          quantity: 1,
          id: "item_2",
        },
      ],
    }

    expect(() => prepareConfirmInventoryInput({ input })).toThrow(MedusaError)
    expect(() => prepareConfirmInventoryInput({ input })).toThrow(
      `Variant pv_2 does not have any inventory items associated with it.`
    )
  })

  it("should list a preferred location first when no location has availability", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 1,
                    reserved_quantity: 1, // 1 - 1 = 0 < 2: no availability
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 4,
                    reserved_quantity: 3, // 4 - 3 = 1 < 2: no availability
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 2,
          id: "item_1",
        },
      ],
      preferred_location_ids_by_variant: { pv_1: ["sl_2"] },
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 2,
          allow_backorder: false,
          location_ids: ["sl_2", "sl_1"],
        },
      ],
    })
  })

  it("should list a preferred location first when both locations have availability", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 10,
                    reserved_quantity: 0,
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 10,
                    reserved_quantity: 0,
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 1,
          id: "item_1",
        },
      ],
      preferred_location_ids_by_variant: { pv_1: ["sl_2"] },
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 1,
          allow_backorder: false,
          location_ids: ["sl_2", "sl_1"],
        },
      ],
    })
  })

  it("should ignore preferred locations that are not linked to the sales channel", () => {
    const input = {
      sales_channel_id: "sc_1",
      variants: [
        {
          id: "pv_1",
          manage_inventory: true,
          inventory_items: [
            {
              inventory_item_id: "ii_1",
              variant_id: "pv_1",
              required_quantity: 1,
              inventory: [
                {
                  location_levels: {
                    stocked_quantity: 1,
                    reserved_quantity: 1, // 1 - 1 = 0 < 2: no availability
                    location_id: "sl_1",
                    stock_locations: [
                      {
                        id: "sl_1",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
                {
                  location_levels: {
                    stocked_quantity: 4,
                    reserved_quantity: 3, // 4 - 3 = 1 < 2: no availability
                    location_id: "sl_2",
                    stock_locations: [
                      {
                        id: "sl_2",
                        sales_channels: [{ id: "sc_1" }],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
      items: [
        {
          variant_id: "pv_1",
          quantity: 2,
          id: "item_1",
        },
      ],
      preferred_location_ids_by_variant: { pv_1: ["sl_9"] },
    }

    const result = prepareConfirmInventoryInput({ input })

    expect(result).toEqual({
      items: [
        {
          id: "item_1",
          inventory_item_id: "ii_1",
          required_quantity: 1,
          quantity: 2,
          allow_backorder: false,
          location_ids: ["sl_1", "sl_2"],
        },
      ],
    })
  })

  it("should prefer a different location for each variant and fall back when necessary", () => {
    const variants = ["pv_1", "pv_2", "pv_3"].map((id, i) => ({
      id,
      manage_inventory: true,
      inventory_items: [
        {
          inventory_item_id: `ii_${i + 1}`,
          variant_id: id,
          required_quantity: 1,
          inventory: ["sl_1", "sl_2"].map((locationId) => ({
            location_levels: {
              stocked_quantity: id === "pv_3" && locationId === "sl_2" ? 0 : 10,
              reserved_quantity: 0,
              location_id: locationId,
              stock_locations: [
                {
                  id: locationId,
                  sales_channels: [{ id: "sc_1" }],
                },
              ],
            },
          })),
        },
      ],
    }))

    const result = prepareConfirmInventoryInput({
      input: {
        sales_channel_id: "sc_1",
        variants,
        items: variants.map(({ id }, i) => ({
          variant_id: id,
          quantity: 1,
          id: `item_${i + 1}`,
        })),
        preferred_location_ids_by_variant: {
          pv_1: ["sl_1"],
          pv_2: ["sl_2", "sl_2", "sl_9"],
          pv_3: ["sl_2"],
        },
      },
    })

    expect(result.items.map((item) => item.location_ids)).toEqual([
      ["sl_1", "sl_2"],
      ["sl_2", "sl_1"],
      ["sl_1"],
    ])
  })
})

describe("getPreferredLocationIdsByVariant", () => {
  it("should only prefer selected shipping locations matching each variant's profile", () => {
    const items = [
      { variant_id: "pv_1", requires_shipping: true, profile: "sp_1" },
      { variant_id: "pv_2", requires_shipping: true, profile: "sp_2" },
      { variant_id: "pv_3", requires_shipping: false, profile: "sp_1" },
      { variant_id: "pv_4", requires_shipping: true, profile: "sp_3" },
    ].map(({ profile, ...item }) => ({
      ...item,
      variant: { product: { shipping_profile: { id: profile } } },
    }))
    const shippingOptions = [
      { id: "so_1", shipping_profile_id: "sp_1", location: "sl_1" },
      { id: "so_2", shipping_profile_id: "sp_2", location: "sl_2" },
      { id: "so_3", shipping_profile_id: "sp_3", location: "sl_3" },
    ].map(({ location, ...option }) => ({
      ...option,
      service_zone: { fulfillment_set: { location: { id: location } } },
    }))

    expect(
      getPreferredLocationIdsByVariant({
        cart: {
          items,
          shipping_methods: [
            { shipping_option_id: "so_2" },
            { shipping_option_id: "so_1" },
            { shipping_option_id: "so_2" },
          ],
        },
        shippingOptions,
      })
    ).toEqual({ pv_1: ["sl_1"], pv_2: ["sl_2"] })
  })
})
