// The module only runs with the flag on: the workflows SDK then fails a
// definition only for this module's SDK, and the event bus takes a group router.
process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2 = "true"
