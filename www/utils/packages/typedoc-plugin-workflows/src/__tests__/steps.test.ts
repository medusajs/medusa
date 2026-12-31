import { describe, expect, it } from "vitest"
import { convert, getLatestTags, getStepTree } from "./convert.js"

const STEPS = `
export const validateStep = createStep(
  "validate",
  (input: { id: string }, { container }) => {
    const service = container.resolve(Modules.ORDER)
    return service.validate(input)
  }
)
export const createOrderStep = createStep(
  "create-order",
  (input: { id: string }) => input,
  (id: string, { container }) => {
    const service = container.resolve(Modules.API_KEY)
    service.delete(id)
  }
)
export const useQueryGraphStep = createStep(
  "use-query-graph-step",
  (input: { entity: string }) => input
)
`

async function getSteps(
  body: string,
  stepIds: string[],
  steps = STEPS
): Promise<ReturnType<typeof getStepTree>> {
  const { get } = await convert({
    steps,
    workflows: `
export const orderWorkflow = createWorkflow(
  "order",
  (input: { id: string }) => {
    ${body}
  }
)`,
    registered: { order: stepIds },
  })

  return getStepTree(get("orderWorkflow").documents)
}

describe("workflow steps", () => {
  it("attaches the steps in the order that they run", async () => {
    expect(
      await getSteps(
        `validateStep(input)
    const order = createOrderStep(input)
    return new WorkflowResponse(order)`,
        ["validate", "create-order"]
      )
    ).toEqual([["1 @step validateStep"], ["2 @step createOrderStep"]])
  })

  it("attaches steps in the returned value", async () => {
    expect(
      await getSteps("return new WorkflowResponse(createOrderStep(input))", [
        "create-order",
      ])
    ).toEqual([["1 @step createOrderStep"]])
    expect(
      await getSteps("return createOrderStep(input) as any", ["create-order"])
    ).toEqual([["1 @step createOrderStep"]])
  })

  it("ignores calls that aren't steps of the workflow", async () => {
    expect(
      await getSteps(
        `const id = transform({ input }, (data) => data.input.id)
    let unused
    validateStep(input)
    createOrderStep({ id })`,
        ["create-order"]
      )
    ).toEqual([["1 @step createOrderStep"]])
  })

  it("attaches steps that are renamed in the workflow", async () => {
    expect(
      await getSteps(
        `const { entity } = useQueryGraphStep({ entity: "order" }).config({
      name: "get-order",
    })
    useQueryGraphStep({ entity: "cart" }).config({ async: true, name: "get-cart" })
    validateStep(input).config({ async: true })
    createOrderStep(input).config({ name: "not-registered" })`,
        ["get-order", "get-cart", "validate"]
      )
    ).toEqual([
      ["1 @step useQueryGraphStep"],
      ["2 @step useQueryGraphStep"],
      ["3 @step validateStep"],
    ])
  })

  it("attaches parallel steps at the same depth", async () => {
    expect(
      await getSteps(
        `const [order] = parallelize(
      createOrderStep(input),
      useQueryGraphStep({ entity: "order" }).config({ name: "get-order" }),
      input.id
    )
    validateStep(input)`,
        ["create-order", "get-order", "validate"]
      )
    ).toEqual([
      ["1 @step createOrderStep"],
      ["1 @step useQueryGraphStep"],
      ["2 @step validateStep"],
    ])
    expect(
      await getSteps("parallelize()\n    validateStep(input)", ["validate"])
    ).toEqual([["1 @step validateStep"]])
  })

  it("finds the ID of steps in variables and objects", async () => {
    expect(
      await getSteps(
        `exportedIdStep(input)
    localIdStep(input)
    objectStep(input)
    objectVariableStep(input)`,
        ["exported-id", "local-id", "object", "object-variable"],
        `
export const exportedId = "exported-id"
export const exportedIdStep = createStep(exportedId, (input: unknown) => input)
const localId = "local-id"
export const localIdStep = createStep(localId, (input: unknown) => input)
export const objectStep = createStep(
  { name: "object", async: true },
  (input: unknown) => input
)
const objectVariableId = "object-variable"
export const objectVariableStep = createStep(
  { name: objectVariableId },
  (input: unknown) => input
)`
      )
    ).toEqual([
      ["1 @step exportedIdStep"],
      ["2 @step localIdStep"],
      ["3 @step objectStep"],
      ["4 @step objectVariableStep"],
    ])
  })

  it("finds the ID of steps that are wrapped in a function", async () => {
    expect(
      await getSteps(
        "wrappedStep(input)",
        ["wrapped"],
        `
const wrappedStepId = "wrapped"
const innerStep = createStep(wrappedStepId, (input: unknown) => input)
export const wrappedStep = (
  input: unknown
): ReturnType<StepFunction<unknown, unknown>> => innerStep(input)`
      )
    ).toEqual([["1 @step wrappedStep"]])
  })
})

describe("steps in conditions", () => {
  it("nests the steps in a when document with its condition", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
export const orderWorkflow = createWorkflow(
  "order",
  (input: { id: string }) => {
    validateStep(input)
    when({ input }, ({ input }: any) => !!input.id).then(() => {
      const order = createOrderStep(input)
      parallelize(
        useQueryGraphStep({ entity: "order" }).config({ name: "get-order" }),
        useQueryGraphStep({ entity: "cart" }).config({ name: "get-cart" })
      )
      return order
    })
    when("named", { input }, function ({ input }: any) { return input.id }).then(
      function () {
        return validateStep(input)
      }
    )
  }
)`,
      registered: {
        order: ["validate", "create-order", "get-order", "get-cart"],
      },
    })
    const { documents } = get("orderWorkflow")

    expect(getStepTree(documents)).toEqual([
      ["1 @step validateStep"],
      [
        "2 @when when",
        ["2 @step createOrderStep"],
        ["2 @step useQueryGraphStep"],
        ["2 @step useQueryGraphStep"],
      ],
      ["3 @when when", ["3 @step validateStep"]],
    ])
    expect(
      documents
        ?.slice(1)
        .map(
          ({ comment }) => comment?.getTag("@whenCondition")?.content[0].text
        )
    ).toEqual(["!!input.id", "{ return input.id }"])
  })

  it("supports conditions that return a step without a block", async () => {
    expect(
      await getSteps(
        `const order = when({ input }, () => true).then(() => createOrderStep(input))
    when({ input }, () => true).then(() =>
      useQueryGraphStep({ entity: "order" }).config({ name: "get-order" })
    )
    when({ input }, () => true).then(() => (validateStep(input) as any))`,
        ["create-order", "get-order", "validate"]
      )
    ).toEqual([
      ["1 @when when", ["1 @step createOrderStep"]],
      ["2 @when when", ["2 @step useQueryGraphStep"]],
      ["3 @when when", ["3 @step validateStep"]],
    ])
  })

  it("supports conditions that run in parallel", async () => {
    expect(
      await getSteps(
        `parallelize(
      when({ input }, () => true).then(() => createOrderStep(input)),
      when({ input }, () => false).then(() => {
        useQueryGraphStep({ entity: "order" })
      }),
      validateStep(input)
    )
    validateStep(input)`,
        ["create-order", "use-query-graph-step", "validate"]
      )
    ).toEqual([
      ["1 @when when", ["1 @step createOrderStep"]],
      ["1 @when when", ["1 @step useQueryGraphStep"]],
      ["1 @step validateStep"],
      ["2 @step validateStep"],
    ])
  })

  it("ignores conditions without steps", async () => {
    expect(
      await getSteps(
        `when({ input }, () => true).then(() => {
      let unused
      transform({ input }, (data) => data)
    })
    const condition = () => true
    when({ input }, condition).then(() => createOrderStep(input))`,
        ["create-order"]
      )
    ).toEqual([])
  })
})

describe("tags", () => {
  it("tags steps and workflows with the resources they resolve", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
export const orderWorkflow = createWorkflow("order", (input: { id: string }) => {
  validateStep(input)
  createOrderStep(input)
  when({ input }, () => true).then(() => {
    useQueryGraphStep({ entity: "order" })
  })
})`,
      registered: {
        order: ["validate", "create-order", "use-query-graph-step"],
      },
    })

    expect(getLatestTags(get("validateStep").comment)).toEqual([
      "order",
      "step",
    ])
    expect(getLatestTags(get("createOrderStep").comment)).toEqual([
      "api key",
      "step",
    ])
    expect(getLatestTags(get("orderWorkflow").comment)).toEqual([
      "api key",
      "order",
      "query",
      "workflow",
    ])
  })

  it("adds the tags of nested workflows, whatever their order is", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
export const firstWorkflow = createWorkflow("first", (input: { id: string }) => {
  secondWorkflow.runAsStep({ input })
})
export const secondWorkflow = createWorkflow("second", (input: { id: string }) => {
  createOrderStep(input)
  thirdWorkflow.runAsStep({ input }).config({ name: "renamed" })
})
export const thirdWorkflow = createWorkflow("third", (input: { id: string }) => {
  validateStep(input)
})`,
      registered: {
        first: ["second-as-step"],
        second: ["create-order", "renamed"],
        third: ["validate"],
      },
    })

    expect(getStepTree(get("firstWorkflow").documents)).toEqual([
      ["1 @workflowStep secondWorkflow"],
    ])
    expect(getStepTree(get("secondWorkflow").documents)).toEqual([
      ["1 @step createOrderStep"],
      ["2 @workflowStep thirdWorkflow"],
    ])
    expect(getLatestTags(get("firstWorkflow").signatures?.[0].comment)).toEqual(
      ["api key", "order", "workflow"]
    )
  })
})
