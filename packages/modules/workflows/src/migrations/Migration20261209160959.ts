import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261209160959 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "workflow_run" add column if not exists "root_run_id" text null, add column if not exists "parent_step_attempt" integer null, add column if not exists "completes_parent_step" boolean not null default false;`);

    this.addSql(`drop index if exists "IDX_workflow_step_owner";`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_workflow_step_active_owner" ON "workflow_step" ("owner") WHERE status IN ('waiting', 'compensating') AND owner IS NOT NULL AND deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "workflow_run" drop column if exists "root_run_id", drop column if exists "parent_step_attempt", drop column if exists "completes_parent_step";`);

    this.addSql(`drop index if exists "IDX_workflow_step_active_owner";`);

    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_workflow_step_owner" ON "workflow_step" ("owner") WHERE status = 'waiting' AND owner IS NOT NULL AND deleted_at IS NULL;`);
  }

}
