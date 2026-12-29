import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261221035245 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`alter table if exists "event_bus_message" add column if not exists "priority" integer not null default 100, add column if not exists "dedup_id" text null, add column if not exists "event_group_id" text null, add column if not exists "delay_ms" integer null;`);
    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'dead', 'grouped'));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_claim" ON "event_bus_message" ("priority", "available_at", "id") WHERE status = 'pending' AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_bus_message_dedup" ON "event_bus_message" ("dedup_id") WHERE status = 'pending' AND dedup_id IS NOT NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_group" ON "event_bus_message" ("event_group_id") WHERE status = 'grouped' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_group_expiry" ON "event_bus_message" ("available_at") WHERE status = 'grouped' AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`drop index if exists "IDX_event_bus_message_claim";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_dedup";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_group";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_group_expiry";`);
    this.addSql(`alter table if exists "event_bus_message" drop column if exists "priority", drop column if exists "dedup_id", drop column if exists "event_group_id", drop column if exists "delay_ms";`);

    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'dead'));`);
  }

}
