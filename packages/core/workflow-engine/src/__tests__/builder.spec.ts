import {
  defineWorkflow,
  skipStep,
  stepOutput,
  waitStep,
} from "../definition/builder"
import { StepContext } from "../definition/types"

async function invoke(result: unknown) {
  const definition = defineWorkflow({
    id: "wf",
    steps: [{ id: "a", invoke: () => result }],
  })
  return definition.steps[0].invoke({} as StepContext)
}

describe("defineWorkflow", () => {
  it.each([[{ kind: "skip" }], [{ kind: "wait" }], [{ kind: "output" }]])(
    "treats returned domain data shaped like %j as the step's output",
    async (data) => {
      await expect(invoke(data)).resolves.toEqual({
        kind: "output",
        output: data,
        compensateInput: data,
      })
    }
  )

  it("treats the results of the step helpers as control results", async () => {
    await expect(invoke(skipStep())).resolves.toEqual({ kind: "skip" })
    await expect(invoke(waitStep())).resolves.toEqual({ kind: "wait" })
    await expect(invoke(stepOutput(1, 2))).resolves.toEqual({
      kind: "output",
      output: 1,
      compensateInput: 2,
    })
  })
})
