import { Migration } from "@medusajs/deps/mikro-orm/migrations"

export class Migration20260101000000 extends Migration {
  async up(): Promise<void> {
    this.addSql(`create table "post" ("id" text not null);`)
  }

  async down(): Promise<void> {
    this.addSql(`drop table "post";`)
  }
}
