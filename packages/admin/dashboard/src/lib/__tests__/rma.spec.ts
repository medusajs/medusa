import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { getEstimatedDifference } from "../rma"

const makePreview = (
  pendingDifference: number,
  items: { total: number; return_requested_total: number }[]
) =>
  ({
    summary: { pending_difference: pendingDifference },
    items,
  }) as unknown as HttpTypes.AdminOrderPreview

describe("getEstimatedDifference", () => {
  it("should subtract only the total of the returned units of a line", () => {
    const preview = makePreview(0, [
      { total: 899.82, return_requested_total: 449.91 },
    ])

    expect(getEstimatedDifference(preview, preview.items)).toBe(-449.91)
  })

  it("should net out an exchanged unit against an outbound item of the same price", () => {
    const preview = makePreview(449.91, [
      { total: 899.82, return_requested_total: 449.91 },
    ])

    expect(getEstimatedDifference(preview, preview.items)).toBe(0)
  })

  it("should sum the returned totals of several lines", () => {
    const preview = makePreview(0, [
      { total: 30, return_requested_total: 10 },
      { total: 20, return_requested_total: 20 },
    ])

    expect(getEstimatedDifference(preview, preview.items)).toBe(-30)
  })
})
