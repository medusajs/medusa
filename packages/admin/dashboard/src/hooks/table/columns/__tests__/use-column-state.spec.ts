import { describe, expect, it } from "vitest"
import { HttpTypes } from "@medusajs/types"

import {
  getViewColumnOrder,
  getViewColumnVisibility,
} from "../use-column-state"

const column = (
  field: string,
  default_visible: boolean,
  default_order: number
): HttpTypes.AdminColumn =>
  ({
    id: field,
    name: field,
    field,
    sortable: false,
    hideable: true,
    default_visible,
    default_order,
  }) as HttpTypes.AdminColumn

const apiColumns = [
  column("display_id", true, 100),
  column("email", true, 200),
  column("created_at", false, 300),
  column("my_column", true, 660),
  column("other_new_column", false, 700),
]

// Saved before `my_column` and `other_new_column` existed
const savedView = {
  visible_columns: ["display_id", "email"],
  column_order: ["email", "display_id", "created_at"],
}

describe("getViewColumnVisibility", () => {
  it("keeps the saved visibility of columns that existed when the view was saved", () => {
    const visibility = getViewColumnVisibility(savedView, apiColumns)

    expect(visibility.display_id).toBe(true)
    expect(visibility.email).toBe(true)
    expect(visibility.created_at).toBe(false)
  })

  it("uses the default visibility for columns added after the view was saved", () => {
    const visibility = getViewColumnVisibility(savedView, apiColumns)

    expect(visibility.my_column).toBe(true)
    expect(visibility.other_new_column).toBe(false)
  })

  it("keeps a column hidden when the user hid it in the saved view", () => {
    const visibility = getViewColumnVisibility(
      {
        visible_columns: ["display_id"],
        column_order: ["display_id", "email", "my_column"],
      },
      apiColumns
    )

    expect(visibility.my_column).toBe(false)
  })
})

describe("getViewColumnOrder", () => {
  it("appends new columns after the saved order, in their default order", () => {
    expect(getViewColumnOrder(savedView, apiColumns)).toEqual([
      "email",
      "display_id",
      "created_at",
      "my_column",
      "other_new_column",
    ])
  })

  it("returns the saved order unchanged when no columns were added", () => {
    const order = ["email", "display_id", "created_at", "my_column", "other_new_column"]

    expect(getViewColumnOrder({ column_order: order }, apiColumns)).toEqual(order)
  })

  it("returns the saved order when columns haven't loaded yet", () => {
    expect(getViewColumnOrder(savedView, undefined)).toEqual(
      savedView.column_order
    )
  })
})
