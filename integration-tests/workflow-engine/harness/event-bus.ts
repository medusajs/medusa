import type { EventBusTypes } from "@medusajs/framework/types"
import { Pool } from "pg"

/**
 * An event bus that records what it publishes in `e2e_event`. The node wraps
 * it with `withEventGrouping`, as Medusa wraps every event bus, so the
 * workflows module stages grouped events in its outbox and publishes them
 * through `emit` when the root run succeeds.
 */
export class RecordingEventBus {
  constructor(
    private readonly node: string,
    private readonly pool: Pool
  ) {}

  async emit(
    data: EventBusTypes.Message<unknown> | EventBusTypes.Message<unknown>[]
  ) {
    const messages = Array.isArray(data) ? data : [data]
    for (const message of messages) {
      await this.pool.query(
        `INSERT INTO e2e_event (node, name, data) VALUES ($1, $2, $3::jsonb)`,
        [this.node, message.name, JSON.stringify(message.data ?? null)]
      )
    }
  }

  // Groups the module does not own are not used by the fixtures.
  async releaseGroupedEvents() {}
  async clearGroupedEvents() {}
  subscribe() {
    return this
  }
  unsubscribe() {
    return this
  }
  addInterceptor() {
    return this
  }
  removeInterceptor() {
    return this
  }
}
