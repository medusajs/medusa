const {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} = require("@medusajs/framework/workflows-sdk")

const history = []
const reserve = createStep(
  "fixture-reserve",
  async ({ id }) => {
    history.push(`reserve:${id}`)
    return new StepResponse(id, id)
  },
  async (id) => {
    history.push(`release:${id}`)
  }
)

const confirm = createStep(
  { name: "fixture-confirm", maxRetries: 1 },
  async (id) => {
    const attempt = `confirm:${id}`
    const retry = history.includes(attempt)
    history.push(attempt)
    if (!retry || id === "fail") {
      throw new Error("fixture confirmation failed")
    }
    return new StepResponse(id)
  }
)

exports.recoveryWorkflow = createWorkflow("fixture-recovery", function (input) {
  return new WorkflowResponse(confirm(reserve(input)))
})

exports.history = history
