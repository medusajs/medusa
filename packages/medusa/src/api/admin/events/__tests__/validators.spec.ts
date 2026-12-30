import { zodValidator } from "@medusajs/framework"
import {
  AdminDiscardFailedEvents,
  AdminGetDeliveredEventsParams,
  AdminGetFailedEventsParams,
  AdminGetQueuedEventsParams,
  AdminRetryFailedEvents,
} from "../validators"

describe("AdminRetryFailedEvents", () => {
  it.each([
    { all: true },
    { filters: { id: ["evbus_1"] } },
    { filters: { failed_at: { $gte: "2026-12-22T10:00:00Z" } } },
  ])("accepts %j", async (body) => {
    await expect(zodValidator(AdminRetryFailedEvents, body)).resolves.toEqual(
      body
    )
  })

  // Each of these would otherwise retry every failed event.
  it.each([
    {},
    { filters: {} },
    { filters: { id: [] } },
    { filters: { failed_at: {} } },
    { filters: { ids: ["evbus_1"] } },
    { all: false },
  ])("rejects %j", async (body) => {
    await expect(zodValidator(AdminRetryFailedEvents, body)).rejects.toThrow()
  })
})

describe("AdminDiscardFailedEvents", () => {
  it("needs at least one id", async () => {
    await expect(
      zodValidator(AdminDiscardFailedEvents, { ids: [] })
    ).rejects.toThrow()
  })
})

describe("list params", () => {
  it.each([
    AdminGetDeliveredEventsParams,
    AdminGetFailedEventsParams,
    AdminGetQueuedEventsParams,
  ])("reject a limit above what the event bus returns", async (params) => {
    await expect(zodValidator(params, {})).resolves.toEqual(
      expect.objectContaining({ limit: 20, offset: 0 })
    )
    await expect(zodValidator(params, { limit: "500" })).resolves.toEqual(
      expect.objectContaining({ limit: 500 })
    )
    await expect(zodValidator(params, { limit: "501" })).rejects.toThrow()
  })
})
