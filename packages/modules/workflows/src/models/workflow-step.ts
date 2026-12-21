import { model } from "@medusajs/framework/utils"

/**
 * One step of a run, written once per transition.
 */
export const WorkflowStep = model
  .define("workflow_step", {
    run_id: model.text().primaryKey(),
    step_id: model.text().primaryKey(),
    status: model.text(),
    attempt: model.number().default(0),
    has_output: model.boolean().default(false),
    output: model.text().nullable(),
    compensate_input: model.text().nullable(),
    compensate_uses_output: model.boolean().default(false),
    error: model.text().nullable(),
    skip_reason: model.text().nullable(),
    pending_failure: model.json().nullable(),
    started_at: model.dateTime().nullable(),
    finished_at: model.dateTime().nullable(),
    owner: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_workflow_step_active_owner",
      on: ["owner"],
      where: "status IN ('waiting', 'compensating') AND owner IS NOT NULL",
    },
  ])
  .skipDeletedAtIndex()
