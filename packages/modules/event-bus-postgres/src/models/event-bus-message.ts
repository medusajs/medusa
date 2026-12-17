import { model } from "@medusajs/framework/utils"

/**
 * One emitted event, whatever its number of subscribers. `available_at` is
 * when a pending row is due, or, while `owner` holds it, when the lease ends.
 * A dead row keeps the time it died there, and is purged after 30 days.
 */
export const EventBusMessage = model
  .define("event_bus_message", {
    id: model.id({ prefix: "evbus" }).primaryKey(),
    event_name: model.text(),
    data: model.json().nullable(),
    metadata: model.json().nullable(),
    status: model.enum(["pending", "dead"]).default("pending"),
    max_attempts: model.number().default(1),
    backoff: model.json().nullable(),
    attempts: model.number().default(0),
    deliveries: model.number().default(0),
    completed_subscriber_ids: model.json().nullable(),
    owner: model.text().nullable(),
    available_at: model.dateTime(),
    last_error: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_event_bus_message_pending",
      on: ["available_at"],
      where: "status = 'pending'",
    },
    {
      name: "IDX_event_bus_message_dead",
      on: ["available_at"],
      where: "status = 'dead'",
    },
  ])
  .skipDeletedAtIndex()
