import { DeclarationReflection, ReflectionType } from "typedoc"
import { describe, expect, it } from "vitest"
import { convert, getStepTree, getTags } from "./convert.js"

function getHook(workflow: DeclarationReflection, name: string) {
  const hook = workflow.documents
    ?.flatMap((document) => [document, ...(document.children || [])])
    .find((document) => document.name === name)?.parent

  return hook as DeclarationReflection
}

function getWorkflow(body: string, comment = "") {
  return `
export type OrderInput = {
  id: string
  additional_data?: Record<string, unknown>
}
${comment}
export const orderWorkflow = createWorkflow("order", (input: OrderInput) => {
  ${body}
})`
}

describe("workflow hooks", () => {
  it("creates a hook with an example and its input", async () => {
    const { get } = await convert({
      workflows: getWorkflow(`const orderCreated = createHook("orderCreated", {
    order_id: input.id,
    additional_data: input.additional_data,
  })
  return new WorkflowResponse(input, { hooks: [orderCreated] })`),
      registered: { order: ["orderCreated"] },
    })
    const workflow = get("orderWorkflow")
    const hook = getHook(workflow, "orderCreated")
    const input = hook.signatures?.[0].parameters?.[0]

    expect(getStepTree(workflow.documents)).toEqual([["1 @hook orderCreated"]])
    expect(hook.comment?.summary).toEqual([
      {
        kind: "text",
        text: "This step is a hook that you can inject custom functionality into.",
      },
    ])
    expect(getTags(hook.comment, "@tags")).toEqual(["hook"])
    expect(getTags(hook.comment, "@example")).toEqual([
      `import { orderWorkflow } from "@medusajs/medusa/core-flows"

orderWorkflow.hooks.orderCreated(
\t(async ({ order_id, additional_data }, { container }) => {
\t\t//TODO
\t})
)`,
    ])
    expect(input?.name).toBe("input")
    expect(input?.type).toMatchObject({ type: "reference", name: "object" })
    expect(input?.comment?.summary[0].text).toBe("The input data for the hook.")
    const additionalData =
      input?.type?.type === "reference" &&
      input.type.reflection instanceof DeclarationReflection &&
      input.type.reflection.getChildByName("additional_data")
    expect(additionalData && additionalData.comment?.summary[0].text).toContain(
      "Additional data that can be passed through the `additional_data` property"
    )
    const hooks = workflow.getChildByName("hooks") as DeclarationReflection
    expect(
      (hooks.type as ReflectionType).declaration.children?.includes(hook)
    ).toBe(true)
  })

  it("documents each hook of a workflow with multiple hooks", async () => {
    const { get } = await convert({
      workflows:
        getWorkflow(`const validate = createHook("validate", { id: input.id })
  const orderCreated = createHook("orderCreated", { order: input })
  return new WorkflowResponse(input, { hooks: [validate, orderCreated] })`),
      registered: { order: ["validate", "orderCreated"] },
    })
    const workflow = get("orderWorkflow")

    expect(getStepTree(workflow.documents)).toEqual([
      ["1 @hook validate"],
      ["2 @hook orderCreated"],
    ])
    expect(
      ["validate", "orderCreated"].map(
        (name) =>
          getTags(getHook(workflow, name).comment, "@example")[0].split("\n")[3]
      )
    ).toEqual([
      "\t(async ({ id }, { container }) => {",
      "\t(async ({ order }, { container }) => {",
    ])
  })

  it("uses the hook's description in the workflow's comment", async () => {
    const { get } = await convert({
      workflows: getWorkflow(
        `createHook("orderCreated", { id: input.id })`,
        `/**
 * Create an order.
 *
 * @property hooks.orderCreated - Runs after the order is created.
 */`
      ),
      registered: { order: ["orderCreated"] },
    })

    expect(
      getHook(get("orderWorkflow"), "orderCreated").comment?.summary[0].text
    ).toBe("Runs after the order is created.")
  })

  it("supports hooks that receive the workflow's input", async () => {
    const { get } = await convert({
      workflows: getWorkflow(`createHook("validate", input)`),
      registered: { order: ["validate"] },
    })
    const hook = getHook(get("orderWorkflow"), "validate")

    expect(hook.signatures?.[0].parameters?.[0].type?.toString()).toBe(
      "OrderInput"
    )
    expect(getTags(hook.comment, "@example")[0]).toContain(
      "(async ({ id, additional_data }, { container })"
    )
  })

  it("supports hooks in conditions", async () => {
    const { get } = await convert({
      workflows: getWorkflow(`let assigned
  when({ input }, () => true).then(() => {
    createHook("nested", { id: input.id })
  })
  when({ input }, () => true).then(() => {
    assigned = createHook("assigned", { id: input.id })
  })`),
      registered: { order: ["nested", "assigned"] },
    })

    expect(getStepTree(get("orderWorkflow").documents)).toEqual([
      ["1 @when when", ["1 @hook nested"]],
      ["2 @when when", ["2 @hook assigned"]],
    ])
  })

  it("doesn't add hooks that are ignored", async () => {
    const { get } = await convert({
      workflows: getWorkflow(`/**
   * @ignore
   */
  createHook("internal", { id: input.id })
  createHook("visible", { id: input.id })`),
      registered: { order: ["internal", "visible"] },
    })

    expect(getStepTree(get("orderWorkflow").documents)).toEqual([
      ["1 @hook visible"],
    ])
  })

  it("imports the workflows of the loyalty plugin from its package", async () => {
    const { get } = await convert({
      workflows: getWorkflow(`createHook("validate", { id: input.id })`),
      registered: { order: ["validate"] },
      workflowsPath: "plugins/loyalty/src/workflows/order.ts",
    })

    expect(
      getTags(getHook(get("orderWorkflow"), "validate").comment, "@example")[0]
    ).toContain(
      `import { orderWorkflow } from "@medusajs/loyalty-plugin/workflows"`
    )
  })
})
