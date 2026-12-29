import {
  defineJoinerConfig,
  model,
  Modules,
  TransactionState,
} from "@medusajs/framework/utils"

/**
 * The shape executions are listed in. It has no table: list and retrieve read
 * the run tables and map them to it. It lives outside `src/models`, so the
 * module loader does not load it as an entity and no migration creates it.
 */
export const WorkflowExecution = model.define("workflow_execution", {
  id: model.id({ prefix: "wf_exec" }).primaryKey(),
  // As before, executions can be linked by any of these.
  workflow_id: model.text().primaryKey(),
  transaction_id: model.text().primaryKey(),
  run_id: model.text().primaryKey(),
  execution: model.json().nullable(),
  context: model.json().nullable(),
  state: model.enum(TransactionState),
  retention_time: model.number().nullable(),
  status: model.text(),
  result: model.json().nullable(),
  finished_at: model.dateTime().nullable(),
  retain_until: model.dateTime().nullable(),
  parent_run_id: model.text().nullable(),
  parent_step_id: model.text().nullable(),
})

export const joinerConfig = defineJoinerConfig(Modules.WORKFLOW_ENGINE, {
  models: [WorkflowExecution],
})
