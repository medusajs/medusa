import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261219164706 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "event_bus_message" ("id" text not null, "event_name" text not null, "data" jsonb null, "metadata" jsonb null, "status" text check ("status" in ('pending', 'dead', 'grouped')) not null default 'pending', "priority" integer not null default 100, "dedup_id" text null, "event_group_id" text null, "delay_ms" integer null, "max_attempts" integer not null default 1, "backoff" jsonb null, "attempts" integer not null default 0, "deliveries" integer not null default 0, "completed_subscriber_ids" jsonb not null default '[]', "owner" text null, "available_at" timestamptz not null, "last_error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_bus_message_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_pending" ON "event_bus_message" ("available_at") WHERE status = 'pending' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_claim" ON "event_bus_message" ("priority", "available_at", "id") WHERE status = 'pending' AND deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_bus_message_dedup" ON "event_bus_message" ("dedup_id") WHERE status = 'pending' AND dedup_id IS NOT NULL AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_group" ON "event_bus_message" ("event_group_id") WHERE status = 'grouped' AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "event_bus_message" cascade;`);
  }

}
