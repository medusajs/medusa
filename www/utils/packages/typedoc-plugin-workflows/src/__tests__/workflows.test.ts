import path from "path"
import { Application } from "typedoc"
import { afterEach, describe, expect, it, vi } from "vitest"
import WorkflowsPlugin from "../plugin.js"
import { convert, getStepTree, getTags } from "./convert.js"

const STEPS = `
/**
 * Validate an order.
 */
export const validateStep = createStep(
  "validate",
  (input: { id: string }) => input
)
export const acquireLockStep = createStep(
  "acquire-lock",
  (input: { key: string; timeout?: number }) => input
)
`

const WORKFLOW = `
/**
 * Create an order.
 */
export const orderWorkflow = createWorkflow(
  "order",
  (input: { id: string }) => {
    validateStep(input)
  }
)`

afterEach(() => {
  vi.restoreAllMocks()
})

describe("workflows", () => {
  it("does nothing when the plugin is disabled", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: WORKFLOW,
      registered: { order: ["validate"] },
      enabled: false,
    })

    expect(get("orderWorkflow").documents).toBeUndefined()
  })

  it("supports projects without workflows", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: "export const value = 1",
      registered: {},
    })

    expect(get("validateStep").documents).toBeUndefined()
  })

  it("shows the comments of workflows and steps on their signatures", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: WORKFLOW,
      registered: { order: ["validate"] },
    })

    expect(get("orderWorkflow").signatures?.[0].comment?.summary[0].text).toBe(
      "Create an order."
    )
    expect(get("validateStep").signatures?.[0].comment?.summary[0].text).toBe(
      "Validate an order."
    )
  })

  it("finds the ID of workflows in variables and objects", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
const localId = "local"
export const localWorkflow = createWorkflow(localId, (input: { id: string }) => {
  validateStep(input)
})
export const objectWorkflow = createWorkflow(
  { name: "object" },
  function (input: { id: string }) {
    validateStep(input)
  }
)`,
      registered: { local: ["validate"], object: ["validate"] },
    })

    const steps = [["1 @step validateStep"]]
    expect(getStepTree(get("localWorkflow").documents)).toEqual(steps)
    expect(getStepTree(get("objectWorkflow").documents)).toEqual(steps)
  })

  it("skips workflows that it can't read the steps of", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
const composer = (input: { id: string }) => {
  validateStep(input)
}
export const variableWorkflow = createWorkflow("variable", composer)
export const expressionWorkflow = createWorkflow(
  "expression",
  (input: { id: string }) => new WorkflowResponse(validateStep(input))
)
/** @ignore */
export const ignoredWorkflow = createWorkflow(
  "ignored",
  (input: { id: string }) => {
    validateStep(input)
  }
)
export const unregisteredWorkflow = createWorkflow(
  "unregistered",
  (input: { id: string }) => {
    validateStep(input)
  }
)`,
      registered: {
        variable: ["validate"],
        expression: ["validate"],
        ignored: ["validate"],
      },
    })

    expect(get("variableWorkflow").documents).toBeUndefined()
    expect(get("expressionWorkflow").documents).toBeUndefined()
    expect(get("unregisteredWorkflow").documents).toEqual([])
  })
})

describe("events", () => {
  const events = [
    {
      name: "order.created",
      description: "Emitted when an order is created.",
      payload: "{ id }",
      workflows: ["orderWorkflow"],
      since: "2.1.0",
    },
    {
      name: "order.placed",
      description: "Emitted when an order is placed.",
      payload: "{ id }",
      workflows: ["orderWorkflow", "otherWorkflow"],
      deprecated: true,
      deprecated_message: "Use order.created",
      since: "2.0.0",
    },
    {
      name: "order.updated",
      description: "Emitted when an order is updated.",
      payload: "{ id }",
      workflows: ["orderWorkflow"],
      deprecated: true,
    },
    {
      name: "cart.created",
      description: "Emitted when a cart is created.",
      payload: "{ id }",
      workflows: ["cartWorkflow"],
    },
  ]

  it("adds the events that a workflow emits", async () => {
    const { get } = await convert({
      steps: STEPS,
      workflows: WORKFLOW,
      registered: { order: ["validate"] },
      events,
    })

    expect(getTags(get("orderWorkflow").comment, "@workflowEvent")).toEqual([
      "order.created -- Emitted when an order is created. -- { id } -- since: 2.1.0",
      "order.placed -- Emitted when an order is placed. -- { id } -- deprecated -- Use order.created -- since: 2.0.0",
      "order.updated -- Emitted when an order is updated. -- { id } -- deprecated",
    ])
  })

  it("reads the generated events once", () => {
    vi.spyOn(process, "cwd").mockReturnValue(path.join(__dirname, "..", ".."))
    const plugin = new WorkflowsPlugin({
      options: { addDeclaration: vi.fn() },
      converter: { on: vi.fn() },
    } as unknown as Application)

    plugin.readEventsJson()
    const readEvents = plugin["events"]
    plugin.readEventsJson()

    expect(readEvents.length).toBeGreaterThan(0)
    expect(readEvents[0]).toHaveProperty("workflows")
    expect(plugin["events"]).toBe(readEvents)
  })
})

describe("locks", () => {
  const convertLock = async (body: string) => {
    const { get } = await convert({
      steps: STEPS,
      workflows: `
export const orderWorkflow = createWorkflow("order", (input: { id: string }) => {
  ${body}
})`,
      registered: { order: ["validate", "acquire-lock"] },
    })

    return getTags(get("orderWorkflow").comment, "@workflowLock")
  }

  it("adds the lock that a workflow acquires", async () => {
    expect(
      await convertLock(`acquireLockStep({
    key: input.id,
    timeout: 30,
  })`)
    ).toEqual([
      "input.id --- acquireLockStep({  key: input.id,  timeout: 30,})",
    ])
  })

  it("adds locks that are acquired in a condition", async () => {
    expect(
      await convertLock(`when({ input }, () => true).then(() => {
    acquireLockStep({ key: input.id })
  })`)
    ).toEqual(["input.id --- acquireLockStep({ key: input.id })"])
  })

  it("doesn't add a lock without its key", async () => {
    expect(await convertLock("validateStep(input)")).toEqual([])
    expect(
      await convertLock(`const key = input.id
  acquireLockStep({ key })`)
    ).toEqual([])
  })
})
