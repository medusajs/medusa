import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223163358 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "asset_reference" drop constraint if exists "asset_reference_asset_id_reference_reference_id_unique";`);
    this.addSql(`alter table if exists "asset" drop constraint if exists "asset_file_id_provider_id_unique";`);
    this.addSql(`create table if not exists "asset" ("id" text not null, "file_id" text not null, "provider_id" text not null, "url" text not null, "filename" text not null, "mime_type" text not null, "size" integer not null, "access" text check ("access" in ('public', 'private')) not null default 'public', "alt_text" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "asset_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_asset_deleted_at" ON "asset" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_asset_url" ON "asset" ("url") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_asset_file_id_provider_id_unique" ON "asset" ("file_id", "provider_id") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "asset_reference" ("id" text not null, "asset_id" text not null, "reference" text not null, "reference_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "asset_reference_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_asset_reference_asset_id" ON "asset_reference" ("asset_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_asset_reference_deleted_at" ON "asset_reference" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_asset_reference_asset_id_reference_reference_id_unique" ON "asset_reference" ("asset_id", "reference", "reference_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_asset_reference_reference_reference_id" ON "asset_reference" ("reference", "reference_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "asset_reference" add constraint "asset_reference_asset_id_foreign" foreign key ("asset_id") references "asset" ("id") on update cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "asset_reference" drop constraint if exists "asset_reference_asset_id_foreign";`);

    this.addSql(`drop table if exists "asset" cascade;`);

    this.addSql(`drop table if exists "asset_reference" cascade;`);
  }

}
