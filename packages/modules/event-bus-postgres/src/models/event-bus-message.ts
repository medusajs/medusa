import { EventPriority, model } from "@medusajs/framework/utils"

/**
 * One emitted event, whatever its number of subscribers. Delivered rows are
 * deleted, or kept for the `deliveredRetentionMinutes` option.
 */
export const EventBusMessage = model
  .define("event_bus_message", {
    id: model.id({ prefix: "evbus" }).primaryKey(),
    event_name: model.text(),
    data: model.json().nullable(),
    metadata: model.json().nullable(),
    // A dead row's delivery failed for good. It is kept for the
    // `deadLetterRetentionDays` option. A grouped row waits for its group to
    // be released or cleared. A queued row waits behind its ordering key's
    // head, the key's only pending row.
    status: model
      .enum(["pending", "queued", "dead", "grouped", "delivered"])
      .default("pending"),
    // Lower is claimed first.
    priority: model.number().default(EventPriority.DEFAULT),
    // `job:<jobId>` or `dedup:<id>`. Unique among pending and queued rows, so
    // an emit with the id of one is dropped.
    dedup_id: model.text().nullable(),
    event_group_id: model.text().nullable(),
    // Rows that share a key are delivered one at a time, in `ordering_seq`
    // order: the position in the key's queue, which starts over once the key
    // drains.
    ordering_key: model.text().nullable(),
    ordering_seq: model.number().nullable(),
    // A grouped row's `delay`, which starts when its group is released.
    delay_ms: model.number().nullable(),
    // Resolved from the emit options when the event is stored.
    max_attempts: model.number().default(1),
    backoff: model.json().nullable(),
    // Deliveries that finished with a failed subscriber.
    attempts: model.number().default(0),
    // Times the row was claimed. A claim that is neither an attempt nor the
    // current one had its lease expire, as when its worker crashed.
    deliveries: model.number().default(0),
    // Subscribers that succeeded, skipped when the event is delivered again.
    completed_subscriber_ids: model.json<string[]>().default([]),
    // The dispatcher holding the row. Writes after a claim match on it, so a
    // dispatcher whose lease expired can't change the row.
    owner: model.text().nullable(),
    // When a pending row is due, or, while `owner` holds it, when the lease
    // ends. A dead row keeps the time it died, a delivered one when it was
    // delivered, and a grouped row when it expires.
    available_at: model.dateTime(),
    last_error: model.text().nullable(),
    // The failures `last_error` joins, one per subscriber. Kept, like it, when
    // a dead letter is retried.
    subscriber_errors: model
      .json<{ subscriber_id: string | null; message: string }[]>()
      .default([]),
    // The `deleteOnDelivery` emit option: deleted once delivered, whatever the
    // `deliveredRetentionMinutes`.
    delete_on_delivery: model.boolean().default(false),
  })
  .indexes([
    {
      name: "IDX_event_bus_message_pending",
      on: ["available_at"],
      where: "status = 'pending'",
    },
    {
      // Serves the purge of expired dead letters and their listing, newest
      // first, without reading pending rows.
      name: "IDX_event_bus_message_dead_available_at",
      on: ["available_at"],
      where: "status = 'dead'",
    },
    {
      name: "IDX_event_bus_message_claim",
      // Matches the claim's order in full: rows of one emit share
      // `available_at`, and a partial match sorts the whole backlog.
      on: ["priority", "available_at", "id"],
      where: "status = 'pending'",
    },
    {
      // Renamed with its predicate: the migration generator doesn't diff
      // index predicates.
      name: "IDX_event_bus_message_dedup_live",
      on: ["dedup_id"],
      unique: true,
      where: "status IN ('pending', 'queued') AND dedup_id IS NOT NULL",
    },
    {
      // One head per ordering key: a key never has two messages in flight.
      name: "IDX_event_bus_message_ordering_head",
      on: ["ordering_key"],
      unique: true,
      where: "status = 'pending' AND ordering_key IS NOT NULL",
    },
    {
      name: "IDX_event_bus_message_ordering_queued",
      on: ["ordering_key", "ordering_seq"],
      where: "status = 'queued'",
    },
    {
      // Dead letters per event, for the depth metric and for listing them by
      // event, without reading the rest of the table.
      name: "IDX_event_bus_message_dead",
      on: ["event_name", "available_at"],
      where: "status = 'dead'",
    },
    {
      name: "IDX_event_bus_message_group",
      on: ["event_group_id"],
      where: "status = 'grouped'",
    },
    {
      // Serves the purge of expired groups without reading pending rows.
      name: "IDX_event_bus_message_group_expiry",
      on: ["available_at"],
      where: "status = 'grouped'",
    },
    {
      // Serves the purge and the listing, newest first. Listing by name scans
      // it: one more index would cost every kept event more than that saves.
      name: "IDX_event_bus_message_delivered_available_at",
      on: ["available_at"],
      where: "status = 'delivered'",
    },
  ])
  .skipDeletedAtIndex()
