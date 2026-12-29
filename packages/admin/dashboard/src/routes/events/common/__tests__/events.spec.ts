import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { filterSubscribers } from "../../event-subscriber-list/filter-subscribers"
import { buildFailedEventParams } from "../../failed-event-list/use-failed-event-table-query"
import { formatWait } from "../../queued-event-list/format-wait"
import { getEventNames } from "../get-event-names"

const subscribers = [
  { id: "email", events: ["order.placed", "order.canceled"], source: "src/a" },
  { id: null, events: ["*"], source: "@acme/plugin" },
  { id: "erp", events: ["order.placed"], source: null },
] as HttpTypes.AdminEventSubscriber[]

describe("buildFailedEventParams", () => {
  it("retries everything only when nothing filters the list", () => {
    expect(buildFailedEventParams({ offset: "20" }).selection).toEqual({
      all: true,
    })
    // A filter that was added but not filled in yet.
    expect(buildFailedEventParams({ name: "[]" }).selection).toEqual({
      all: true,
    })
  })

  it("retries what the filters show", () => {
    const { searchParams, selection } = buildFailedEventParams({
      subscriber_id: '["email"]',
      failed_at: '{"$gte":"2026-12-22T00:00:00.000Z"}',
      order: "failed_at",
    })

    expect(searchParams).toEqual(
      expect.objectContaining({
        subscriber_id: ["email"],
        order: "failed_at",
        offset: 0,
      })
    )
    expect(selection).toEqual({
      filters: {
        subscriber_id: ["email"],
        failed_at: { $gte: "2026-12-22T00:00:00.000Z" },
      },
    })
  })
})

describe("formatWait", () => {
  it.each([
    [0, "0s"],
    [4_400, "4s"],
    [65_000, "1m 5s"],
    [3_600_000, "1h"],
    [3_605_000, "1h"],
    [90_061_000, "1d 1h"],
  ])("formats %d ms as %s", (ms, expected) => {
    expect(formatWait(ms)).toBe(expected)
  })
})

describe("getEventNames", () => {
  it("lists each event once, without the wildcard", () => {
    expect(getEventNames(subscribers)).toEqual([
      "order.canceled",
      "order.placed",
    ])
    expect(getEventNames(subscribers, ["order.placed", "a.removed"])).toEqual([
      "a.removed",
      "order.canceled",
      "order.placed",
    ])
  })
})

describe("filterSubscribers", () => {
  it("matches the id, events and source", () => {
    const ids = (text: string) =>
      filterSubscribers(subscribers, text).map(({ id }) => id)

    expect(ids("EMAIL")).toEqual(["email"])
    expect(ids("order.placed")).toEqual(["email", "erp"])
    expect(ids("acme")).toEqual([null])
    expect(ids(" ")).toHaveLength(3)
  })
})
