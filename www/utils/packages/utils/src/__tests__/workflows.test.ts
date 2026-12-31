import { describe, expect, it } from "vitest"
import { cleanUpHookInput, getHookChildren } from "../hooks-util.js"
import {
  getStepInputType,
  getStepOutputType,
  isWorkflowStep,
} from "../step-utils.js"
import {
  getWorkflowInputType,
  getWorkflowOutputType,
  isWorkflow,
} from "../workflow-utils.js"
import { convert } from "./convert.js"

const SDK = `
export type WorkflowData<T = unknown> = { __type: string; value: T }
export interface ExportedWorkflow<TInput, TOutput> {
  run(input: TInput): TOutput
}
export interface StepFunctionReturnConfig<TOutput> {
  config(config: { name?: string }): TOutput
}
export type ReturnWorkflow<TInput, TOutput, THooks = {}> = {
  (): { id: string } & ExportedWorkflow<TInput, TOutput>
} & { runAsStep(input: TInput): TOutput; hooks: THooks }
export type StepFunction<TInput, TOutput> = TInput extends never[] ? {
  (): WorkflowData<TOutput> & StepFunctionReturnConfig<TOutput>
} : {
  (input: WorkflowData<TInput> | TInput): WorkflowData<TOutput> & {
    [K in keyof TOutput]: TOutput[K]
  } & StepFunctionReturnConfig<TOutput> & { extra: string }
}
export type Order = { id: string }
export type InvokeFn<TInput> = (input: TInput) => void
`

const convertFunction = async (type: string) =>
  convert(`${SDK}
/** @function */
export declare const value: ${type}
export function other(): void {}`)

describe("workflows", () => {
  it("gets the input and output of workflows", async () => {
    const { getSignature } = await convertFunction(
      "ReturnWorkflow<Order, string>"
    )
    const workflow = getSignature("value")

    expect(isWorkflow(workflow)).toBe(true)
    expect(getWorkflowInputType(workflow)?.toString()).toBe("Order")
    expect(getWorkflowOutputType(workflow)?.toString()).toBe("string")
  })

  it.each(["unknown", "void", "any", "never"])(
    "ignores the input and output of type %s",
    async (type) => {
      const { getSignature } = await convertFunction(
        `ReturnWorkflow<${type}, ${type}>`
      )

      expect(getWorkflowInputType(getSignature("value"))).toBeUndefined()
      expect(getWorkflowOutputType(getSignature("value"))).toBeUndefined()
    }
  )

  it("ignores other functions", async () => {
    const { getSignature } = await convertFunction(
      "ReturnWorkflow<Order, Order>"
    )

    expect(isWorkflow(getSignature("other"))).toBe(false)
    expect(getWorkflowInputType(getSignature("other"))).toBeUndefined()
  })
})

describe("steps", () => {
  it("gets the input and output of steps", async () => {
    const { getSignature } = await convertFunction("StepFunction<Order, Order>")
    const step = getSignature("value")

    expect(isWorkflowStep(step)).toBe(true)
    expect(getStepInputType(step)?.toString()).toBe("Order")
    expect(getStepOutputType(step)?.toString()).toContain("Order")
  })

  it("supports steps that are wrapped in a function", async () => {
    const { getSignature } = await convert(`${SDK}
export function wrapped<T>(): ReturnType<StepFunction<T, Order[]>> {
  return {} as any
}
export function wrappedVoid<T>(): ReturnType<StepFunction<T, void>> {
  return {} as any
}
export function returnType(): ReturnType<() => string> { return "" }`)

    expect(isWorkflowStep(getSignature("wrapped"))).toBe(true)
    expect(getStepInputType(getSignature("wrapped"))?.toString()).toBe("T")
    expect(getStepOutputType(getSignature("wrapped"))?.toString()).toBe(
      "Order[]"
    )
    expect(getStepOutputType(getSignature("wrappedVoid"))).toBeUndefined()
    expect(isWorkflowStep(getSignature("returnType"))).toBe(false)
  })

  it("ignores other functions", async () => {
    const { getSignature } = await convertFunction("StepFunction<Order, Order>")

    expect(isWorkflowStep(getSignature("other"))).toBe(false)
    expect(getStepInputType(getSignature("other"))).toBeUndefined()
    expect(getStepOutputType(getSignature("other"))).toBeUndefined()
  })
})

describe("hooks", () => {
  it.each([
    ["{ validate: () => void }", ["validate"]],
    [
      "{ validate: () => void } & { created: () => void } & Order",
      ["validate", "created"],
    ],
    ["string", []],
  ])("gets the hooks in %s", async (hooks, expected) => {
    const { get } = await convertFunction(
      `ReturnWorkflow<Order, Order, ${hooks}>`
    )

    expect(getHookChildren(get("value")).map(({ name }) => name)).toEqual(
      expected
    )
  })

  it("returns nothing for reflections without hooks", async () => {
    const { get } = await convertFunction("ReturnWorkflow<Order, Order>")

    expect(getHookChildren()).toEqual([])
    expect(getHookChildren(get("other"))).toEqual([])
  })

  const HOOK_INPUT = `{
  order: WorkflowData<Order>
  merged: { __type: string } & Order
  references: Order & StepFunctionReturnConfig<string>
  additional_data?: Order
}`

  const expectedTypes = {
    additional_data: "Record<string, unknown> | undefined",
    merged: "Order",
    order: "Order",
    references: "Order & StepFunctionReturnConfig<string>",
  }

  it("cleans up the input of an invoke parameter", async () => {
    const { getSignature } = await convert(`${SDK}
export function hook(invoke: InvokeFn<${HOOK_INPUT}>): void {}
export function invalidHook(invoke: string): void {}`)
    const [input] = cleanUpHookInput(getSignature("hook").parameters!)

    expect(input.name).toBe("input")
    expect(
      Object.fromEntries(
        ("children" in input ? input.children || [] : []).map((child) => [
          child.name,
          child.type?.toString(),
        ])
      )
    ).toEqual(expectedTypes)
    expect(cleanUpHookInput(getSignature("invalidHook").parameters!)).toEqual(
      []
    )
  })

  it("cleans up parameters with an object type", async () => {
    const { getSignature } = await convert(`${SDK}
export function hook(input: ${HOOK_INPUT}): void {}`)
    const { parameters } = getSignature("hook")
    const [{ type }] = cleanUpHookInput(parameters!)

    expect(
      type?.type === "reflection" &&
        Object.fromEntries(
          type.declaration.children!.map((child) => [
            child.name,
            child.type?.toString(),
          ])
        )
    ).toEqual(expectedTypes)
  })

  it("doesn't change the type of a referenced intersection", async () => {
    const { get, getSignature } = await convert(`${SDK}
export type HookInput = Order & { name: string }
export function hook(input: HookInput): void {}`)
    cleanUpHookInput(getSignature("hook").parameters!)

    expect(get("HookInput").type?.toString()).toBe("Order & { name: string }")
  })

  it("cleans up parameters that reference a type", async () => {
    const { get, getSignature } = await convert(`${SDK}
export interface HookInput ${HOOK_INPUT}
export function hook(input: HookInput, id: string): void {}`)
    const { parameters } = getSignature("hook")

    expect(cleanUpHookInput(parameters!)).toEqual(parameters)
    expect(
      Object.fromEntries(
        get("HookInput").children!.map(({ name, type }) => [
          name,
          type?.toString(),
        ])
      )
    ).toEqual(expectedTypes)
  })
})
