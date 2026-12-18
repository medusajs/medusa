import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261221035900 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`drop index if exists "IDX_event_bus_message_dedup";`);

    this.addSql(`alter table if exists "event_bus_message" add column if not exists "ordering_key" text null, add column if not exists "ordering_seq" integer null;`);
    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'waiting', 'dead', 'grouped'));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_bus_message_dedup_queued" ON "event_bus_message" ("dedup_id") WHERE status IN ('pending', 'waiting') AND dedup_id IS NOT NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_bus_message_ordering_head" ON "event_bus_message" ("ordering_key") WHERE status = 'pending' AND ordering_key IS NOT NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_ordering_waiting" ON "event_bus_message" ("ordering_key", "ordering_seq") WHERE status = 'waiting' AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`drop index if exists "IDX_event_bus_message_dedup_queued";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_ordering_head";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_ordering_waiting";`);
    this.addSql(`alter table if exists "event_bus_message" drop column if exists "ordering_key", drop column if exists "ordering_seq";`);

    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'dead', 'grouped'));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_bus_message_dedup" ON "event_bus_message" ("dedup_id") WHERE status = 'pending' AND dedup_id IS NOT NULL AND deleted_at IS NULL;`);
  }

}
