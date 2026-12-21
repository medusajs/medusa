import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261221033824_InitialSetupMigration extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "event_bus_message" ("id" text not null, "event_name" text not null, "data" jsonb null, "metadata" jsonb null, "status" text check ("status" in ('pending', 'dead')) not null default 'pending', "max_attempts" integer not null default 1, "backoff" jsonb null, "attempts" integer not null default 0, "deliveries" integer not null default 0, "completed_subscriber_ids" jsonb not null default '[]', "owner" text null, "available_at" timestamptz not null, "last_error" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_bus_message_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_pending" ON "event_bus_message" ("available_at") WHERE status = 'pending' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_dead_available_at" ON "event_bus_message" ("available_at") WHERE status = 'dead' AND deleted_at IS NULL;`);
  }

}
