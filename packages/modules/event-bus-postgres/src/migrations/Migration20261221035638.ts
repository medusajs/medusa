import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261221035638 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_event_bus_message_dead" ON "event_bus_message" ("event_name", "available_at") WHERE status = 'dead' AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_event_bus_message_dead";`);
  }

}
