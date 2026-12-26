import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223180557 extends Migration {

  override async up(): Promise<void> {
    // Block writes so no duplicate can be added between the clean-up and the index creation
    this.addSql(`lock table "product_variant_product_image" in share row exclusive mode;`);
    this.addSql(`delete from "product_variant_product_image" where "id" in (select "id" from (select "id", row_number() over (partition by "variant_id", "image_id" order by "created_at", "id") as "copy" from "product_variant_product_image" where "deleted_at" is null) as "links" where "copy" > 1);`);

    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_variant_product_image_variant_id_image_id_unique" ON "product_variant_product_image" ("variant_id", "image_id") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_product_variant_product_image_variant_id_image_id_unique";`);
  }

}
