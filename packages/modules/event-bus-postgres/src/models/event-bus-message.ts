import { model } from "@medusajs/framework/utils"

/**
 * One emitted event, whatever its number of subscribers. `available_at` is
 * when a pending row is due, or, while `owner` holds it, when the lease ends.
 * A dead row keeps the time it died there, and is purged after 30 days. A
 * grouped row waits for its group's release and keeps when it expires there;
 * its `delay_ms` is applied once the group is released.
 *
 * Of the rows that share an `ordering_key`, only the head is pending; the
 * others wait, in `ordering_seq` order, and keep when they are due in
 * `available_at`.
 */
export const EventBusMessage = model
  .define("event_bus_message", {
    id: model.id({ prefix: "evbus" }).primaryKey(),
    event_name: model.text(),
    data: model.json().nullable(),
    metadata: model.json().nullable(),
    status: model
      .enum(["pending", "waiting", "dead", "grouped"])
      .default("pending"),
    priority: model.number().default(100),
    dedup_id: model.text().nullable(),
    event_group_id: model.text().nullable(),
    ordering_key: model.text().nullable(),
    ordering_seq: model.number().nullable(),
    max_attempts: model.number().default(1),
    backoff: model.json().nullable(),
    attempts: model.number().default(0),
    deliveries: model.number().default(0),
    completed_subscriber_ids: model.json().nullable(),
    owner: model.text().nullable(),
    available_at: model.dateTime(),
    delay_ms: model.number().nullable(),
    last_error: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_event_bus_message_pending",
      on: ["available_at"],
      where: "status = 'pending'",
    },
    {
      name: "IDX_event_bus_message_claim",
      on: ["priority", "available_at"],
      where: "status = 'pending'",
    },
    {
      name: "IDX_event_bus_message_dedup_queued",
      on: ["dedup_id"],
      unique: true,
      where: "status IN ('pending', 'waiting')",
    },
    {
      // One head per ordering key: a key never has two messages in flight.
      name: "IDX_event_bus_message_ordering_head",
      on: ["ordering_key"],
      unique: true,
      where: "status = 'pending' AND ordering_key IS NOT NULL",
    },
    {
      name: "IDX_event_bus_message_ordering_waiting",
      on: ["ordering_key", "ordering_seq"],
      where: "status = 'waiting'",
    },
    {
      name: "IDX_event_bus_message_group",
      on: ["event_group_id"],
      where: "status = 'grouped'",
    },
    {
      name: "IDX_event_bus_message_dead",
      on: ["available_at"],
      where: "status = 'dead'",
    },
  ])
  .skipDeletedAtIndex()
