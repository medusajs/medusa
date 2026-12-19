import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261218063258 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" add column if not exists "delay_ms" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_bus_message" drop column if exists "delay_ms";`);
  }

}
