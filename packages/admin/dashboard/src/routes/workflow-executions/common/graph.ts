import { HttpTypes } from "@medusajs/types"
import { getStepName, groupStepsByDepth } from "../utils"

type Step = HttpTypes.AdminWorkflowExecutionStep

export const NODE_WIDTH = 216
export const NODE_HEIGHT = 40
const GAP_X = 24
const GAP_Y = 48
const PADDING = 24

export type GraphNode = { step: Step; name: string; x: number; y: number }
export type GraphEdge = { from: GraphNode; to: GraphNode }

/**
 * Dependencies that another dependency already implies are left out, so only
 * the edges that order the steps are drawn.
 */
export const getDirectDependencies = (steps: Step[]): Map<string, string[]> => {
  const dependencies = new Map(
    steps.map((step) => [getStepName(step), step.depends_on ?? []])
  )
  const ancestors = new Map<string, Set<string>>()
  const getAncestors = (name: string): Set<string> => {
    const known = ancestors.get(name)
    if (known) {
      return known
    }
    const result = new Set<string>()
    ancestors.set(name, result)
    for (const dependency of dependencies.get(name) ?? []) {
      result.add(dependency)
      getAncestors(dependency).forEach((ancestor) => result.add(ancestor))
    }
    return result
  }

  return new Map(
    [...dependencies].map(([name, direct]) => [
      name,
      direct.filter(
        (dependency) =>
          dependencies.has(dependency) &&
          !direct.some(
            (other) =>
              other !== dependency && getAncestors(other).has(dependency)
          )
      ),
    ])
  )
}

/**
 * Places steps top to bottom, one row per depth, each near the steps it runs
 * after.
 */
export const layoutGraph = (steps: Step[]) => {
  const dependencies = getDirectDependencies(steps)
  const rows = groupStepsByDepth(steps)
  const widest = Math.max(1, ...rows.map((row) => row.length))
  const width = widest * (NODE_WIDTH + GAP_X) - GAP_X + PADDING * 2
  const nodes = new Map<string, GraphNode>()

  rows.forEach((row, depth) => {
    const parentCenter = (step: Step) => {
      const parents = (dependencies.get(getStepName(step)) ?? []).flatMap(
        (name) => nodes.get(name)?.x ?? []
      )
      return parents.length
        ? parents.reduce((sum, x) => sum + x, 0) / parents.length
        : 0
    }
    const rowWidth = row.length * (NODE_WIDTH + GAP_X) - GAP_X
    row
      .map((step) => ({ step, center: parentCenter(step) }))
      .sort((a, b) => a.center - b.center)
      .forEach(({ step }, index) => {
        const name = getStepName(step)
        nodes.set(name, {
          step,
          name,
          x: (width - rowWidth) / 2 + index * (NODE_WIDTH + GAP_X),
          y: PADDING + depth * (NODE_HEIGHT + GAP_Y),
        })
      })
  })

  const edges: GraphEdge[] = [...nodes.values()].flatMap((to) =>
    (dependencies.get(to.name) ?? []).flatMap((name) => {
      const from = nodes.get(name)
      return from ? [{ from, to }] : []
    })
  )

  return {
    nodes: [...nodes.values()],
    edges,
    width,
    height: PADDING * 2 + rows.length * (NODE_HEIGHT + GAP_Y) - GAP_Y,
  }
}
