import { describe, expect, it } from "vitest"
import type { WorkflowSteps } from "types"
import { createNodeClusters, getNextCluster } from "../workflow-diagram-utils"

const step = (name: string, depth: number) => ({ type: "step", name, depth })
const when = {
  type: "when",
  condition: "true",
  depth: 2,
  steps: [step("third", 1), step("fourth", 2)],
}
const steps = [
  step("first", 1),
  step("second", 2),
  when,
] as unknown as WorkflowSteps

describe("createNodeClusters", () => {
  it("groups steps by depth and flattens conditions", () => {
    expect(createNodeClusters(steps)).toEqual({
      1: [step("first", 1)],
      2: [
        step("second", 2),
        { ...step("third", 2), when },
        { ...step("fourth", 2), when },
      ],
    })
  })
})

describe("getNextCluster", () => {
  it("returns the cluster of the next depth", () => {
    const clusters = createNodeClusters(steps)
    expect(getNextCluster(clusters, 1)).toBe(clusters[2])
    expect(getNextCluster(clusters, 2)).toBeUndefined()
  })
})
