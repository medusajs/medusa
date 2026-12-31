import { beforeEach, describe, expect, it, vi } from "vitest"
import { createProject } from "../../../__tests__/project.js"
import EventsGenerator from "../events.js"

const EVENTS_PATH = "packages/core/utils/src/core-flows/events.ts"
const WORKFLOWS_PATH = "packages/core/core-flows/src/cart/workflows"
const OUTPUT_PATH = "www/utils/generated/events-output.json"

const workflow = (name: string, body: string) =>
  `import { emitEventStep } from "../../common"\nexport const ${name} = createWorkflow("${name}", () => { ${body} })`

const generate = async (
  files: Record<string, string>,
  { dryRun = false } = {}
) => {
  const project = createProject(files)
  await new EventsGenerator({
    paths: [project.resolve(EVENTS_PATH)],
    dryRun,
  }).run()

  return JSON.parse(project.read(OUTPUT_PATH))
}

const EVENTS = `
export const CartWorkflowEvents = {
  /**
   * Emitted when a cart is created.
   *
   * @eventPayload
   * { id }
   *
   * @since 2.1.0
   * @deprecated Use another event.
   */
  CREATED: "cart.created",
  UPDATED: "cart.updated",
  UNUSED: "cart.unused",
} as const
`

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {})
})

describe("EventsGenerator", () => {
  it("retrieves the events with their details and workflows", async () => {
    const events = await generate({
      [EVENTS_PATH]: EVENTS,
      [`${WORKFLOWS_PATH}/create.ts`]: workflow(
        "createCartWorkflow",
        "emitEventStep({ eventName: CartWorkflowEvents.CREATED })"
      ),
    })

    expect(events).toEqual([
      {
        name: "cart.created",
        parentName: "CartWorkflowEvents",
        propertyName: "CREATED",
        payload: "{ id }",
        description: "Emitted when a cart is created.",
        workflows: ["createCartWorkflow"],
        since: "2.1.0",
        deprecated: true,
        deprecated_message: "Use another event.",
      },
    ])
  })

  it("finds workflows that run each other once", async () => {
    const [event] = await generate({
      [EVENTS_PATH]: EVENTS,
      [`${WORKFLOWS_PATH}/a.ts`]: workflow(
        "aWorkflow",
        "emitEventStep(CartWorkflowEvents.UPDATED); bWorkflow.runAsStep()"
      ),
      [`${WORKFLOWS_PATH}/b.ts`]: workflow(
        "bWorkflow",
        "aWorkflow\n.runAsStep(); emitEventStep(CartWorkflowEvents.UPDATED)"
      ),
      [`${WORKFLOWS_PATH}/c.ts`]: workflow(
        "cWorkflow",
        "aWorkflow.runAsStep(); bWorkflow.runAsStep()"
      ),
    })

    expect(event.name).toBe("cart.updated")
    expect(event.workflows.sort()).toEqual([
      "aWorkflow",
      "bWorkflow",
      "cWorkflow",
    ])
  })

  it("ignores commented out events", async () => {
    expect(
      await generate({
        [EVENTS_PATH]: EVENTS,
        [`${WORKFLOWS_PATH}/a.ts`]: workflow(
          "aWorkflow",
          "\n// emitEventStep(CartWorkflowEvents.UPDATED)\n"
        ),
      })
    ).toEqual([])
  })

  it("doesn't write the events in a dry run", async () => {
    expect(
      await generate(
        {
          [EVENTS_PATH]: EVENTS,
          [OUTPUT_PATH]: `["existing"]`,
        },
        { dryRun: true }
      )
    ).toEqual(["existing"])
  })
})
