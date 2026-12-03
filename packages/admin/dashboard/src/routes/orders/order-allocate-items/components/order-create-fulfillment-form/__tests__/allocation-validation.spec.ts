import { describe, expect, it } from "vitest"

import {
  AllocationLineItem,
  getOverAllocatedKeys,
} from "../allocation-validation"

const makeItem = ({
  id,
  inventory,
}: {
  id: string
  inventory: Array<{
    id: string
    levels?: Array<{
      location_id: string
      available_quantity: number | null
      stocked_quantity: number
    }>
  }>
}): AllocationLineItem =>
  ({
    id,
    variant: {
      inventory: inventory.map((inv) => ({
        id: inv.id,
        location_levels: inv.levels,
      })),
    },
  }) as unknown as AllocationLineItem

describe("getOverAllocatedKeys", () => {
  it("keeps flagging an over-allocated item when another item has a valid quantity", () => {
    const items = [
      makeItem({
        id: "item_a",
        inventory: [
          {
            id: "inv_a",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 3,
                stocked_quantity: 3,
              },
            ],
          },
        ],
      }),
      makeItem({
        id: "item_b",
        inventory: [
          {
            id: "inv_b",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 5,
                stocked_quantity: 5,
              },
            ],
          },
        ],
      }),
    ]

    const result = getOverAllocatedKeys({
      items,
      quantities: {
        "item_a-inv_a": "4",
        "item_b-inv_b": "1",
      },
      locationId: "loc_1",
    })

    expect(result).toEqual(["item_a-inv_a"])
  })

  it("checks all items including items hidden by UI filtering", () => {
    const allItems = [
      makeItem({
        id: "item_hidden",
        inventory: [
          {
            id: "inv_hidden",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 2,
                stocked_quantity: 2,
              },
            ],
          },
        ],
      }),
      makeItem({
        id: "item_visible",
        inventory: [
          {
            id: "inv_visible",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 10,
                stocked_quantity: 10,
              },
            ],
          },
        ],
      }),
    ]

    const result = getOverAllocatedKeys({
      items: allItems,
      quantities: {
        "item_hidden-inv_hidden": 3,
        "item_visible-inv_visible": 1,
      },
      locationId: "loc_1",
    })

    expect(result).toEqual(["item_hidden-inv_hidden"])
  })

  it("checks kit components separately and ignores the kit root key", () => {
    const items = [
      makeItem({
        id: "kit_1",
        inventory: [
          {
            id: "comp_1",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 2,
                stocked_quantity: 2,
              },
            ],
          },
          {
            id: "comp_2",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 10,
                stocked_quantity: 10,
              },
            ],
          },
        ],
      }),
    ]

    const result = getOverAllocatedKeys({
      items,
      quantities: {
        "kit_1-": "999",
        "kit_1-comp_1": 4,
        "kit_1-comp_2": 4,
      },
      locationId: "loc_1",
    })

    expect(result).toEqual(["kit_1-comp_1"])
  })

  it("rejects a positive quantity when available_quantity is 0", () => {
    const items = [
      makeItem({
        id: "item_zero",
        inventory: [
          {
            id: "inv_zero",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 0,
                stocked_quantity: 0,
              },
            ],
          },
        ],
      }),
    ]

    expect(
      getOverAllocatedKeys({
        items,
        quantities: { "item_zero-inv_zero": "1" },
        locationId: "loc_1",
      })
    ).toEqual(["item_zero-inv_zero"])

    expect(
      getOverAllocatedKeys({
        items,
        quantities: { "item_zero-inv_zero": "0" },
        locationId: "loc_1",
      })
    ).toEqual([])
  })

  it("skips empty quantities", () => {
    const items = [
      makeItem({
        id: "item_a",
        inventory: [
          {
            id: "inv_a",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 0,
                stocked_quantity: 0,
              },
            ],
          },
        ],
      }),
    ]

    expect(
      getOverAllocatedKeys({
        items,
        quantities: { "item_a-inv_a": "" },
        locationId: "loc_1",
      })
    ).toEqual([])
  })

  it("treats a missing location level at the selected location as 0 available", () => {
    const items = [
      makeItem({
        id: "item_missing",
        inventory: [
          {
            id: "inv_missing",
            levels: [
              {
                location_id: "other_loc",
                available_quantity: 10,
                stocked_quantity: 10,
              },
            ],
          },
        ],
      }),
    ]

    expect(
      getOverAllocatedKeys({
        items,
        quantities: { "item_missing-inv_missing": "1" },
        locationId: "loc_1",
      })
    ).toEqual(["item_missing-inv_missing"])
  })

  it("returns no keys when no location is selected", () => {
    const items = [
      makeItem({
        id: "item_a",
        inventory: [
          {
            id: "inv_a",
            levels: [
              {
                location_id: "loc_1",
                available_quantity: 0,
                stocked_quantity: 0,
              },
            ],
          },
        ],
      }),
    ]

    expect(
      getOverAllocatedKeys({
        items,
        quantities: { "item_a-inv_a": "5" },
        locationId: "",
      })
    ).toEqual([])
  })
})
