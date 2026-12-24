import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261224120838 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`alter table if exists "event_bus_message" add column if not exists "no_retention" boolean not null default false;`);
    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'queued', 'dead', 'grouped', 'delivered'));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_delivered_available_at" ON "event_bus_message" ("available_at") WHERE status = 'delivered' AND deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_delivered" ON "event_bus_message" ("event_name", "available_at") WHERE status = 'delivered' AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop constraint if exists "event_bus_message_status_check";`);

    this.addSql(`drop index if exists "IDX_event_bus_message_delivered_available_at";`);
    this.addSql(`drop index if exists "IDX_event_bus_message_delivered";`);
    this.addSql(`alter table if exists "event_bus_message" drop column if exists "no_retention";`);

    this.addSql(`alter table if exists "event_bus_message" add constraint "event_bus_message_status_check" check("status" in ('pending', 'queued', 'dead', 'grouped'));`);
  }

}
