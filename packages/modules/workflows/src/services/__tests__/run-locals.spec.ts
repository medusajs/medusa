import { createMedusaContainer } from "@medusajs/framework/utils"
import { RunLocals } from "../run-locals"

const key = { workflowId: "wf", transactionId: "trx" }

describe("RunLocals", () => {
  it("wraps the shared container once", () => {
    const locals = new RunLocals(createMedusaContainer(), () => undefined)

    expect(locals.of().container).toBeDefined()
    expect(locals.of().container).toBe(locals.of().container)
    expect(locals.resolve(key).container).toBe(locals.of().container)
  })

  it("keeps no locals for a run it is not driving", async () => {
    const locals = new RunLocals(createMedusaContainer(), () => undefined)
    const run = locals.of(createMedusaContainer())

    await locals.drive(key, run, async () => {})

    expect(locals.resolve(key).container).toBe(locals.of().container)
  })

  it("continues a run with a step completion call's container", async () => {
    const locals = new RunLocals(createMedusaContainer(), () => undefined)
    const shared = locals.of().container
    const container = createMedusaContainer()

    let resolved: unknown
    let driven: unknown
    await locals.withStepCallContainer(key, container, async () => {
      resolved = locals.resolve(key).container
      const run = locals.of()
      await locals.drive(key, run, async () => {})
      driven = run.container
    })

    expect(resolved).toBeDefined()
    expect(resolved).not.toBe(shared)
    expect(driven).not.toBe(shared)
  })

  it("hands a step completion call's container to a run it is driving", async () => {
    const locals = new RunLocals(createMedusaContainer(), () => undefined)
    const run = locals.of()
    const shared = run.container

    await locals.drive(key, run, async () => {
      await locals.withStepCallContainer(
        key,
        createMedusaContainer(),
        async () => {}
      )
    })

    expect(run.container).not.toBe(shared)
  })
})
