import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261202204012 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "product_product_option" add column if not exists "rank" integer not null default 0;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "product_product_option" drop column if exists "rank";`);
  }

}
