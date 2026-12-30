import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261207191402 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "promotion_application_method" add column if not exists "line_item_min_quantity" integer null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "promotion_application_method" drop column if exists "line_item_min_quantity";`);
  }

}
