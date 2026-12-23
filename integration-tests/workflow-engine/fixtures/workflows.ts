import {
  createHook,
  createWorkflow,
  parallelize,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { perform, Script } from "../harness/runtime"
import { FixtureSet, WF } from "./names"
import { scriptedStep } from "./steps"

export interface WorkflowInput {
  script?: Script
  /**
   * Takes the conditional branch of `e2e_complex`.
   */
  flag?: boolean
}

// Stored with every step checkpointed, as workflows with compensation are.
const STORED = { store: true, retentionTime: 3600 }

const s = (input: { script?: Script }, after?: unknown) => ({
  script: input.script,
  after,
})

function linear(version: 1 | 2) {
  const a = scriptedStep("linear-a", { maxRetries: 1 })
  const b = scriptedStep("linear-b", { maxRetries: 1 })
  // Two retries: deploy tests hand a run blocked in it over twice.
  const c = scriptedStep("linear-c", { maxRetries: 2 })
  const d = scriptedStep("linear-d", { maxRetries: 1 })
  const e = scriptedStep("linear-e")
  return createWorkflow(
    { name: WF.linear, ...STORED },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      const rb = b(s(input, ra))
      const rc = c(s(input, rb))
      const rd = d(s(input, rc))
      if (version === 2) {
        return new WorkflowResponse(e(s(input, rd)))
      }
      return new WorkflowResponse(rd)
    }
  )
}

const fanout = (() => {
  const root = scriptedStep("fanout-root")
  const branches = [1, 2, 3, 4, 5].map((i) =>
    scriptedStep(`fanout-p${i}`, { maxRetries: 2 })
  )
  const join = scriptedStep("fanout-join")
  return createWorkflow(
    { name: WF.fanout, ...STORED },
    (input: WorkflowInput) => {
      const r = root(s(input))
      const results = parallelize(
        ...(branches.map((branch) => branch(s(input, r))) as [any, any])
      )
      return new WorkflowResponse(join(s(input, results)))
    }
  )
})()

const grandchild = (() => {
  const g1 = scriptedStep("grandchild-g1", { maxRetries: 1 })
  const g2 = scriptedStep("grandchild-g2", { maxRetries: 1 })
  return createWorkflow(
    { name: WF.grandchild, ...STORED },
    (input: WorkflowInput) =>
      new WorkflowResponse(g2(s(input, g1(s(input)))))
  )
})()

const child = (() => {
  const x = scriptedStep("child-x")
  const y = scriptedStep("child-y")
  return createWorkflow(
    { name: WF.child, ...STORED },
    (input: WorkflowInput) => {
      const rx = x(s(input))
      const rg = grandchild
        .runAsStep({ input: { script: input.script } })
        .config({ name: "child-grandchild" })
      return new WorkflowResponse(y(s(input, [rx, rg])))
    }
  )
})()

const nested = (() => {
  const a = scriptedStep("nested-a")
  const b = scriptedStep("nested-b")
  return createWorkflow(
    { name: WF.nested, ...STORED },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      const rc = child
        .runAsStep({ input: { script: input.script, after: ra } as any })
        .config({ name: "nested-child" })
      return new WorkflowResponse(b(s(input, rc)))
    }
  )
})()

const asyncWorkflow = (() => {
  const before = scriptedStep("async-before")
  const confirm = scriptedStep("async-confirm", {
    async: true,
    waitsForCompletion: true,
  })
  const after = scriptedStep("async-after")
  return createWorkflow(
    { name: WF.async, ...STORED },
    (input: WorkflowInput) => {
      const rb = before(s(input))
      const rc = confirm(s(input, rb))
      return new WorkflowResponse(after(s(input, rc)))
    }
  )
})()

const background = (() => {
  const before = scriptedStep("background-before")
  // Async and returns a response: runs in the background, on a worker.
  const work = scriptedStep("background-work", { async: true, maxRetries: 1 })
  const after = scriptedStep("background-after")
  return createWorkflow(
    { name: WF.background, ...STORED },
    (input: WorkflowInput) => {
      const rb = before(s(input))
      const rw = work(s(input, rb))
      return new WorkflowResponse(after(s(input, rw)))
    }
  )
})()

const retry = (() => {
  const work = scriptedStep("retry-work", { maxRetries: 3, retryInterval: 0.5 })
  const after = scriptedStep("retry-after")
  return createWorkflow(
    { name: WF.retry, ...STORED },
    (input: WorkflowInput) =>
      new WorkflowResponse(after(s(input, work(s(input)))))
  )
})()

const manualRetry = (() => {
  const work = scriptedStep("manual-work", { maxRetries: 1, autoRetry: false })
  const after = scriptedStep("manual-after")
  return createWorkflow(
    { name: WF.manualRetry, ...STORED },
    (input: WorkflowInput) =>
      new WorkflowResponse(after(s(input, work(s(input)))))
  )
})()

const stepTimeout = (() => {
  const slow = scriptedStep("step-timeout-slow", { timeout: 0.5 })
  const after = scriptedStep("step-timeout-after")
  return createWorkflow(
    { name: WF.stepTimeout, ...STORED },
    (input: WorkflowInput) =>
      new WorkflowResponse(after(s(input, slow(s(input)))))
  )
})()

const asyncTimeout = (() => {
  const before = scriptedStep("async-timeout-before")
  const confirm = scriptedStep("async-timeout-confirm", {
    async: true,
    waitsForCompletion: true,
    timeout: 1,
  })
  return createWorkflow(
    { name: WF.asyncTimeout, ...STORED },
    (input: WorkflowInput) =>
      new WorkflowResponse(confirm(s(input, before(s(input)))))
  )
})()

const runTimeout = (() => {
  const a = scriptedStep("run-timeout-a")
  const slow = scriptedStep("run-timeout-slow", { async: true, waitsForCompletion: true })
  const c = scriptedStep("run-timeout-c")
  return createWorkflow(
    { name: WF.runTimeout, ...STORED, timeout: 1 },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      return new WorkflowResponse(c(s(input, slow(s(input, ra)))))
    }
  )
})()

const continueOnFailure = (() => {
  const a = scriptedStep("continue-a")
  const flaky = scriptedStep("continue-flaky", {
    continueOnPermanentFailure: true,
  })
  const c = scriptedStep("continue-c")
  return createWorkflow(
    { name: WF.continueOnFailure, ...STORED },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      return new WorkflowResponse(c(s(input, flaky(s(input, ra)))))
    }
  )
})()

const skipOnFailure = (() => {
  const a = scriptedStep("skip-a")
  const flaky = scriptedStep("skip-flaky", { skipOnPermanentFailure: true })
  const c = scriptedStep("skip-c")
  return createWorkflow(
    { name: WF.skipOnFailure, ...STORED },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      return new WorkflowResponse(c(s(input, flaky(s(input, ra)))))
    }
  )
})()

const events = (() => {
  const e1 = scriptedStep("events-e1", { maxRetries: 2 })
  const e2 = scriptedStep("events-e2", { async: true, maxRetries: 2 })
  const e3 = scriptedStep("events-e3", { maxRetries: 2 })
  return createWorkflow(
    { name: WF.events, ...STORED },
    (input: WorkflowInput) => {
      const r1 = e1(s(input))
      const r2 = e2(s(input, r1))
      return new WorkflowResponse(e3(s(input, r2)))
    }
  )
})()

const complex = (() => {
  const start = scriptedStep("complex-start")
  const left = scriptedStep("complex-left", { maxRetries: 2, retryInterval: 0.2 })
  const right = scriptedStep("complex-right", { async: true, maxRetries: 1 })
  const conditional = scriptedStep("complex-conditional")
  const confirm = scriptedStep("complex-confirm", {
    async: true,
    waitsForCompletion: true,
  })
  const finish = scriptedStep("complex-finish")

  const workflow = createWorkflow(
    { name: WF.complex, ...STORED },
    (input: WorkflowInput) => {
      const rs = start(s(input))
      const shaped = transform({ input, rs }, ({ input, rs }) => ({
        script: input.script,
        after: rs,
      }))
      const [rl, rr] = parallelize(left(shaped), right(shaped))
      const rn = child
        .runAsStep({ input: { script: input.script } })
        .config({ name: "complex-child" })
      const rc = when("complex-when", { input }, ({ input }) => !!input.flag).then(
        () => conditional(s(input, [rl, rr]))
      )
      const rconf = confirm(s(input, [rl, rr, rn, rc]))
      const result = finish(s(input, rconf))
      const hook = createHook("complexFinished", { script: input.script })
      return new WorkflowResponse(result, { hooks: [hook] })
    }
  )

  workflow.hooks.complexFinished(async (hookInput, ctx) => {
    await perform(
      {
        runId: ctx.runId,
        transactionId: ctx.transactionId,
        workflowId: ctx.workflowId,
        step: ctx.stepName,
        attempt: ctx.attempt,
      },
      "invoke",
      hookInput?.script?.[ctx.stepName]
    )
  })

  return workflow
})()

const summary = (() => {
  const a = scriptedStep("summary-a", { noCompensation: true })
  const b = scriptedStep("summary-b", { noCompensation: true })
  const c = scriptedStep("summary-c", { noCompensation: true })
  return createWorkflow(
    { name: WF.summary, store: true, retentionTime: 3600, durability: "summary" },
    (input: WorkflowInput) => {
      const ra = a(s(input))
      return new WorkflowResponse(c(s(input, b(s(input, ra)))))
    }
  )
})()

function scheduled() {
  const tick = scriptedStep("scheduled-tick")
  const slowTick = scriptedStep("scheduled-slow-tick")
  return [
    createWorkflow(
      {
        name: WF.scheduledInterval,
        schedule: { interval: 1000, concurrency: "allow" },
      },
      () => new WorkflowResponse(tick({}))
    ),
    createWorkflow(
      {
        name: WF.scheduledForbid,
        schedule: { interval: 500, concurrency: "forbid" },
      },
      () =>
        new WorkflowResponse(
          slowTick({
            script: { "scheduled-slow-tick": { sleepMs: 1_500 } },
          })
        )
    ),
  ]
}

const base = [
  fanout,
  nested,
  asyncWorkflow,
  background,
  retry,
  manualRetry,
  stepTimeout,
  asyncTimeout,
  runTimeout,
  continueOnFailure,
  skipOnFailure,
  events,
  complex,
  summary,
]

/**
 * The workflows a node registers for a fixture set (see `FixtureSet`). Built
 * on demand: a node only ever creates one definition of `e2e_linear`.
 */
export function fixtureWorkflows(set: FixtureSet): unknown[] {
  switch (set) {
    case "scheduled":
      return [linear(1), ...base, ...scheduled()]
    case "v2":
      return [linear(2), ...base]
    case "without-linear":
      return base
    default:
      return [linear(1), ...base]
  }
}
