const {
  createHook,
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} = require("@medusajs/framework/workflows-sdk")
const { rewardWorkflow } = require("fixture-rewards/workflows")

const exampleStep = createStep(
  "fixture-value",
  async (input, { container }) => {
    const value = container.resolve("example").value()
    const files = container.resolve("file")
    const file = await files.createFiles({
      filename: "fixture.txt",
      mimeType: "text/plain",
      content: "fixture",
      access: "public",
    })
    let contents
    try {
      contents = (await files.getAsBuffer(file.id)).toString()
    } finally {
      await files.deleteFiles(file.id)
    }
    return new StepResponse({
      id: input.id,
      fileUrl: file.url,
      contents,
      value: await value,
      asynchronous: typeof value?.then === "function",
    })
  }
)

exports.exampleWorkflow = createWorkflow("fixture-workflow", function (input) {
  const result = exampleStep(input)
  rewardWorkflow.runAsStep({ input: { id: result.id, amount: 10 } })
  const hook = createHook("exampleFinished", { id: input.id })
  return new WorkflowResponse(result, { hooks: [hook] })
})
