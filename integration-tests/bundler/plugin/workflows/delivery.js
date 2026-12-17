const fs = require("node:fs")
const {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} = require("@medusajs/framework/workflows-sdk")

const deliver = createStep("fixture-plugin-deliver", async ({ id, points }) => {
  fs.appendFileSync(
    process.env.PLUGIN_LOG,
    `${process.env.MEDUSA_WORKER_MODE}:${id}:${points}\n`
  )
  return new StepResponse(id)
})

exports.delivery = createWorkflow("fixture-plugin-delivery", function (input) {
  return new WorkflowResponse(deliver(input))
})
