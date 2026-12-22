import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222112717 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" add column if not exists "subscriber_errors" jsonb not null default '[]';`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop column if exists "subscriber_errors";`);
  }

}
