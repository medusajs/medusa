import { EventBusTypes } from "@medusajs/framework/types"
import {
  getEventSubscribers,
  getEventSubscriberRuns,
  HIDDEN_VALUE,
  maskEventData,
} from "../helpers"

const ORDER_ID = "order_01KD2M8P4T7ZQ0000000000000"

const subscriber = (
  overrides: Partial<EventBusTypes.EventSubscriberDTO>
): EventBusTypes.EventSubscriberDTO => ({
  id: "send-email",
  events: ["order.placed"],
  source: "src/subscribers/send-email.ts",
  in_process: false,
  ...overrides,
})

describe("maskEventData", () => {
  it("hides the token and email of a password reset", () => {
    expect(
      maskEventData({
        entity_id: "customer@medusa.js",
        actor_type: "customer",
        token: "eyJhbGciOiJIUzI1NiJ9.e30.abc",
      })
    ).toEqual({
      entity_id: HIDDEN_VALUE,
      actor_type: HIDDEN_VALUE,
      token: HIDDEN_VALUE,
    })
  })

  it("keeps generated ids, booleans and nulls, at any depth", () => {
    expect(
      maskEventData({
        id: ORDER_ID,
        no_notification: true,
        parent: null,
        phone: 4512345678,
        items: [{ id: ORDER_ID, note: "call me" }, "text"],
      })
    ).toEqual({
      id: ORDER_ID,
      no_notification: true,
      parent: null,
      phone: HIDDEN_VALUE,
      items: [{ id: ORDER_ID, note: HIDDEN_VALUE }, HIDDEN_VALUE],
    })
  })

  it("hides data that isn't an object", () => {
    expect(maskEventData("secret")).toBe(HIDDEN_VALUE)
    expect(maskEventData(undefined)).toBeNull()
  })
})

describe("getEventSubscriberRuns of a delivered event", () => {
  it("tells which subscribers ran, failed for good or were added since", () => {
    const generated = "order.placed-01KD2M8P4T7ZQ0000000000000"
    const event = {
      name: "order.placed",
      delivered_at: new Date(),
      completed_subscriber_ids: ["send-email", generated, generated],
      errors: [
        { subscriber_id: "send-email", message: "429", stack: null },
        { subscriber_id: null, message: "down", stack: null },
        { subscriber_id: "removed", message: "gone", stack: null },
      ],
    } as unknown as EventBusTypes.DeliveredEventDTO

    const subscribers = getEventSubscriberRuns(event, [
      subscriber({}),
      subscriber({ id: null }),
      subscriber({ id: "added" }),
      subscriber({ id: "clear-cache", in_process: true }),
    ])

    expect(
      subscribers.map(({ id, status, registered, error }) => [
        id,
        status,
        registered,
        error?.message ?? null,
      ])
    ).toEqual([
      ["removed", "failed", false, "gone"],
      ["send-email", "succeeded", true, "429"],
      [null, "succeeded", true, "down"],
      [null, "succeeded", true, null],
      ["added", "not_run", true, null],
    ])
  })
})

describe("getEventSubscriberRuns of a failed event", () => {
  it("tells what became of each subscriber, and which are gone", () => {
    const event = {
      name: "order.placed",
      completed_subscriber_ids: ["reserve-points"],
      errors: [
        { subscriber_id: "send-email", message: "429", stack: "at send" },
        { subscriber_id: "legacy-sync", message: "down", stack: null },
      ],
    } as EventBusTypes.FailedEventDTO

    expect(
      getEventSubscriberRuns(event, [
        subscriber({}),
        subscriber({ id: "reserve-points", source: "src/a.ts" }),
        subscriber({ id: "audit-all", events: ["*"], source: "src/b.ts" }),
        subscriber({ id: "other-event", events: ["order.canceled"] }),
        subscriber({ id: "clear-cache", in_process: true }),
      ])
    ).toEqual([
      {
        id: "send-email",
        registered: true,
        source: "src/subscribers/send-email.ts",
        status: "failed",
        error: { message: "429", stack: "at send" },
      },
      {
        id: "legacy-sync",
        registered: false,
        source: null,
        status: "failed",
        error: { message: "down", stack: null },
      },
      {
        id: "audit-all",
        registered: true,
        source: "src/b.ts",
        status: "not_run",
        error: null,
      },
      {
        id: "reserve-points",
        registered: true,
        source: "src/a.ts",
        status: "succeeded",
        error: null,
      },
    ])
  })
})

describe("getEventSubscriberRuns of an event whose worker stopped", () => {
  it("tells that a subscriber didn't finish", () => {
    const event = {
      name: "order.placed",
      completed_subscriber_ids: [],
      errors: [],
    } as unknown as EventBusTypes.FailedEventDTO

    expect(getEventSubscriberRuns(event, [subscriber({})])[0].status).toBe(
      "unfinished"
    )
  })
})

describe("getEventSubscriberRuns without subscriber ids", () => {
  it("lists each subscriber once", () => {
    const event = {
      name: "order.placed",
      completed_subscriber_ids: ["order.placed-01KD2M8P4T7ZQ0000000000000"],
      errors: [{ subscriber_id: null, message: "429", stack: null }],
    } as unknown as EventBusTypes.FailedEventDTO

    expect(
      getEventSubscriberRuns(event, [
        subscriber({ id: null }),
        subscriber({ id: null, source: "src/b.ts" }),
        subscriber({ id: null, source: "src/c.ts" }),
      ]).map(({ id, status }) => [id, status])
    ).toEqual([
      [null, "failed"],
      [null, "not_run"],
      [null, "succeeded"],
    ])
  })
})

describe("getEventSubscribers", () => {
  it("adds failure counts, and lists removed subscribers last", () => {
    expect(
      getEventSubscribers(
        [subscriber({ id: null }), subscriber({}), subscriber({ id: "a" })],
        { "send-email": 2, "legacy-sync": 1 }
      ).map(({ id, registered, failed_count }) => [
        id,
        registered,
        failed_count,
      ])
    ).toEqual([
      ["a", true, 0],
      ["send-email", true, 2],
      [null, true, 0],
      ["legacy-sync", false, 1],
    ])
  })
})
