import { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"
import {
  formatDuration,
  getDisplayStatus,
  getJobName,
  getNotableStep,
  getScheduledFor,
  getStepDeadline,
  getStepTimings,
} from "../common/execution"
import { getDirectDependencies, layoutGraph } from "../common/graph"
import { formatSchedule } from "../workflow-job-list/format-schedule"

type Step = HttpTypes.AdminWorkflowExecutionStep
type Execution = HttpTypes.AdminWorkflowExecution

const step = (name: string, overrides: Partial<Step> = {}): Step => ({
  id: `_root.${name}`,
  step_id: name,
  depends_on: [],
  depth: 1,
  startedAt: 0,
  definition: {},
  invoke: { state: "done", status: "ok" },
  compensate: { state: "dormant", status: "idle" },
  status: "succeeded",
  ...overrides,
})

const execution = (
  steps: Step[],
  overrides: Partial<Execution> = {}
): Execution =>
  ({
    id: "run_1",
    workflow_id: "wf",
    transaction_id: "trx",
    state: "done",
    status: "succeeded",
    created_at: new Date(1000),
    finished_at: new Date(2000),
    execution: { steps: Object.fromEntries(steps.map((s) => [s.id, s])) },
    ...overrides,
  }) as Execution

describe("formatDuration", () => {
  it.each([
    [null, "-"],
    [0, "0 ms"],
    [824, "824 ms"],
    [1449, "1.4 s"],
    [59_960, "1 min"],
    [72_000, "1 min 12 s"],
    [3_600_000, "1 h"],
    [90_061_000, "1 d 1 h"],
  ])("formats %s as %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected)
  })
})

describe("jobs", () => {
  it("reads when a scheduled run was due, and only from scheduled runs", () => {
    expect(
      getScheduledFor({
        workflow_id: "job-sync",
        transaction_id: "schedule:job-sync:2026-12-22T14:00:00.000Z",
      })
    ).toEqual(new Date("2026-12-22T14:00:00.000Z"))
    expect(
      getScheduledFor({ workflow_id: "job-sync", transaction_id: "trx" })
    ).toBeNull()
  })

  it("drops the prefix jobs are registered with", () => {
    expect(getJobName("job-sync")).toBe("sync")
    expect(getJobName("sync-job-list")).toBe("sync-job-list")
  })

  it("describes common schedules and leaves out the rest", () => {
    const t = ((key: string, values?: object) =>
      [key.split(".").at(-1), ...Object.values(values ?? {})].join(" ")) as any
    const cron = (value: string) =>
      formatSchedule(t, { cron: value, interval: null })

    expect(formatSchedule(t, { cron: null, interval: 30_000 })).toBe(
      "every 30 s"
    )
    expect(cron("* * * * *")).toBe("everyMinute")
    expect(cron("*/15 * * * *")).toBe("every 15 min")
    expect(cron("5 * * * *")).toBe("hourly 05")
    expect(cron("0 6 * * *")).toBe("daily 06:00")
    // Not evenly spaced across the hour.
    expect(cron("*/7 * * * *")).toBeNull()
    expect(cron("0 6 * * 1")).toBeNull()
    expect(cron("0 0 6 * * *")).toBeNull()
  })
})

describe("getNotableStep", () => {
  it("prefers what broke over what is still going", () => {
    const steps = [
      step("a", { status: "compensated" }),
      step("b", { status: "failed" }),
      step("c", { status: "compensation_failed" }),
    ]
    expect(
      getNotableStep(execution(steps, { status: "failed" }))?.step_id
    ).toBe("c")
  })

  it("finds the failed step once it is reverted too", () => {
    const steps = [
      step("a", { status: "compensated" }),
      step("b", { status: "compensated", error_message: "broken" }),
    ]
    expect(
      getNotableStep(execution(steps, { status: "compensated" }))?.step_id
    ).toBe("b")
  })

  it("has nothing to point at when the execution succeeded", () => {
    const steps = [step("a", { status: "failed", error_message: "ignored" })]
    expect(getNotableStep(execution(steps))).toBeUndefined()
  })
})

describe("getDisplayStatus", () => {
  it("only shows steps as reverted when they were", () => {
    const reverted = (overrides: Partial<Step>) =>
      getDisplayStatus(step("a", { status: "compensated", ...overrides }))

    expect(reverted({})).toBe("compensated")
    expect(reverted({ error_message: "broken" })).toBe("failed")
    expect(reverted({ definition: { noCompensation: true } })).toBe("succeeded")
  })
})

describe("getStepTimings", () => {
  it("places steps within the execution", () => {
    const { steps } = getStepTimings(
      execution([
        step("a", { startedAt: 1000, finishedAt: 1500 }),
        step("b", { startedAt: 1500, finishedAt: null, status: "running" }),
        step("c", { startedAt: undefined, status: "pending" }),
      ]),
      9999
    )
    expect(steps.get("_root.a")).toMatchObject({ left: 0, width: 50 })
    expect(steps.get("_root.b")).toMatchObject({ left: 50, width: 50 })
    expect(steps.has("_root.c")).toBe(false)
  })

  it("keeps steps timed by another clock within the execution", () => {
    const { steps } = getStepTimings(
      execution([step("a", { startedAt: 900, finishedAt: 2100 })]),
      9999
    )
    expect(steps.get("_root.a")).toMatchObject({ left: 0, width: 100 })
  })
})

describe("getStepDeadline", () => {
  it("adds the timeout, in seconds, to the start", () => {
    expect(
      getStepDeadline(
        step("a", { startedAt: 1000, definition: { timeout: 60 } as any })
      )
    ).toBe(61_000)
    expect(getStepDeadline(step("a", { startedAt: 1000 }))).toBeNull()
  })
})

describe("graph", () => {
  const steps = [
    step("a", { depth: 1 }),
    step("b", { depth: 2, depends_on: ["a"] }),
    step("c", { depth: 2, depends_on: ["a"] }),
    step("d", { depth: 3, depends_on: ["a", "b", "c"] }),
  ]

  it("leaves out dependencies that others imply", () => {
    expect(getDirectDependencies(steps).get("d")).toEqual(["b", "c"])
  })

  it("draws every direct dependency downwards, without overlaps", () => {
    const { nodes, edges } = layoutGraph(steps)

    expect(edges.map(({ from, to }) => `${from.name}>${to.name}`)).toEqual([
      "a>b",
      "a>c",
      "b>d",
      "c>d",
    ])
    expect(edges.every(({ from, to }) => from.y < to.y)).toBe(true)
    expect(new Set(nodes.map(({ x, y }) => `${x},${y}`)).size).toBe(4)
  })
})
