import { defineWorkflow } from "../definition/builder"
import { compile } from "../definition/compile"
import { StepOptions } from "../definition/types"
import { WorkflowRegistry } from "../definition/registry"
import { canTransitionRun, canTransitionStep } from "../runtime/transitions"

const noop = async (): Promise<unknown> => undefined

describe("compile", () => {
  it("indexes steps, edges and depth", () => {
    const compiled = compile(
      defineWorkflow({
        id: "w",
        steps: [
          { id: "a", invoke: noop },
          { id: "b", dependsOn: ["a"], invoke: noop },
          { id: "c", dependsOn: ["a"], invoke: noop },
          { id: "d", dependsOn: ["b", "c"], invoke: noop },
        ],
      })
    )

    expect(compiled.dependents).toEqual([[1, 2], [3], [3], []])
    expect(compiled.depth).toEqual([0, 1, 1, 2])
    expect(compiled.durability).toEqual("none")
  })

  it("rejects duplicate ids and undeclared dependencies", () => {
    expect(() =>
      compile(
        defineWorkflow({
          id: "w",
          steps: [
            { id: "a", invoke: noop },
            { id: "a", invoke: noop },
          ],
        })
      )
    ).toThrow('more than one step with id "a"')

    expect(() =>
      compile(
        defineWorkflow({
          id: "w",
          steps: [{ id: "a", dependsOn: ["b"], invoke: noop }],
        })
      )
    ).toThrow('depends on "b"')
  })

  it.each([
    [{}, {}, "none"],
    [{ idempotent: true }, {}, "summary"],
    [{ store: true }, {}, "summary"],
    [{ retentionTimeMs: 10 }, {}, "summary"],
    [{ timeoutMs: 10 }, {}, "full"],
    [{}, { async: true }, "full"],
    [{}, { retryIntervalMs: 10 }, "full"],
    [{}, { timeoutMs: 10 }, "full"],
    [{ durability: "full" as const }, {}, "full"],
    [{ durability: "none" as const, retentionTimeMs: 10 }, {}, "none"],
    [{ durability: "none" as const, idempotent: true }, {}, "summary"],
    [{ durability: "none" as const }, { async: true }, "full"],
  ])(
    "derives durability from %j and step %j",
    (options, stepOptions, expected) => {
      const compiled = compile(
        defineWorkflow({
          id: "w",
          steps: [{ id: "a", invoke: noop, options: stepOptions }],
          options,
        })
      )
      expect(compiled.durability).toEqual(expected)
    }
  )

  it("promotes stored workflows with compensation handlers to full durability unless summary is explicit", () => {
    const promoted = compile(
      defineWorkflow({
        id: "w-promoted",
        steps: [{ id: "a", invoke: noop, compensate: async () => {} }],
        options: { idempotent: true },
      })
    )
    expect(promoted.durability).toEqual("full")

    const explicitSummary = compile(
      defineWorkflow({
        id: "w-explicit-summary",
        steps: [{ id: "a", invoke: noop, compensate: async () => {} }],
        options: { idempotent: true, durability: "summary" },
      })
    )
    expect(explicitSummary.durability).toEqual("summary")
  })

  it("hashes only step ids and dependencies", () => {
    const hash = (
      steps: Array<{ id: string; dependsOn?: string[]; options?: StepOptions }>,
      options = {}
    ) =>
      compile(
        defineWorkflow({
          id: "w",
          steps: steps.map((step) => ({ ...step, invoke: noop })),
          options,
        })
      ).hash
    const base = hash([
      { id: "a", dependsOn: [] },
      { id: "b", dependsOn: [] },
      { id: "c", dependsOn: ["a", "b"] },
    ])

    expect(
      hash(
        [
          { id: "b", dependsOn: [], options: { maxRetries: 3, async: true } },
          { id: "a", dependsOn: [] },
          { id: "c", dependsOn: ["b", "a"] },
        ],
        { retentionTimeMs: 10, timeoutMs: 5 }
      )
    ).toEqual(base)
    expect(
      hash([
        { id: "a", dependsOn: [] },
        { id: "b", dependsOn: ["a"] },
        { id: "c", dependsOn: ["a", "b"] },
      ])
    ).not.toEqual(base)
    expect(
      hash([
        { id: "a", dependsOn: [] },
        { id: "b", dependsOn: [] },
        { id: "d", dependsOn: ["a", "b"] },
      ])
    ).not.toEqual(base)
  })

  it("keeps the same definition, replaces one with new options and rejects a different shape", () => {
    const registry = new WorkflowRegistry()
    const definition = (id: string, maxRetries?: number) =>
      defineWorkflow({
        id: "w",
        steps: [{ id, invoke: noop, options: { maxRetries } }],
      })

    const first = registry.register(definition("a"))
    expect(registry.register(definition("a"))).toBe(first)
    registry.register(definition("a", 2))
    expect(registry.get("w").steps[0].options.maxRetries).toEqual(2)
    expect(() => registry.register(definition("b"))).toThrow(
      'Workflow with id "w" and step definition already exists.'
    )
  })
})

describe("transitions", () => {
  it("allows the documented run transitions only", () => {
    expect(canTransitionRun("running", "waiting")).toBe(true)
    expect(canTransitionRun("succeeded", "compensating")).toBe(true)
    expect(canTransitionRun("compensated", "running")).toBe(false)
    expect(canTransitionRun("failed", "compensating")).toBe(false)
  })

  it("allows the documented step transitions only", () => {
    expect(canTransitionStep("pending", "running")).toBe(true)
    expect(canTransitionStep("waiting", "succeeded")).toBe(true)
    expect(canTransitionStep("succeeded", "running")).toBe(false)
    expect(canTransitionStep("skipped", "compensating")).toBe(false)
  })
})
