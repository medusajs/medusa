import { HttpTypes } from "@medusajs/types"
import { Text, clx } from "@medusajs/ui"
import { useId, useLayoutEffect, useMemo, useRef } from "react"
import {
  GraphEdge,
  NODE_HEIGHT,
  NODE_WIDTH,
  layoutGraph,
} from "../../../common/graph"
import { useStepStatus } from "./use-step-status"

type StepsGraphProps = {
  execution: HttpTypes.AdminWorkflowExecution
  steps: HttpTypes.AdminWorkflowExecutionStep[]
  selectedId?: string
  onSelect: (id: string) => void
}

// Room for the arrowhead above the node it points to.
const ARROW = 5

const getPath = ({ from, to }: GraphEdge) => {
  const x1 = from.x + NODE_WIDTH / 2
  const y1 = from.y + NODE_HEIGHT
  const x2 = to.x + NODE_WIDTH / 2
  const y2 = to.y - ARROW
  const middle = to.y - (to.y - y1) / 2
  return x1 === x2
    ? `M ${x1} ${y1} V ${y2}`
    : `M ${x1} ${y1} V ${middle} H ${x2} V ${y2}`
}

export const StepsGraph = ({
  execution,
  steps,
  selectedId,
  onSelect,
}: StepsGraphProps) => {
  const getStatus = useStepStatus(execution)
  const markerId = useId()
  const { nodes, edges, width, height } = useMemo(
    () => layoutGraph(steps),
    [steps]
  )

  const container = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = container.current
    if (element) {
      element.scrollLeft = (width - element.clientWidth) / 2
    }
  }, [width])

  return (
    <div
      ref={container}
      className="bg-ui-bg-subtle h-full overflow-auto"
      dir="ltr"
    >
      <div className="relative mx-auto" style={{ width, height }}>
        <svg
          aria-hidden
          width={width}
          height={height}
          className="text-ui-fg-muted absolute inset-0"
          fill="none"
        >
          <defs>
            <marker
              id={markerId}
              orient="auto"
              markerWidth="6"
              markerHeight="6"
              refX="1"
              refY="3"
              markerUnits="userSpaceOnUse"
            >
              <path d="M0 0 L6 3 L0 6 Z" fill="currentColor" />
            </marker>
          </defs>
          {edges.map((edge) => (
            <path
              key={`${edge.from.name}>${edge.to.name}`}
              d={getPath(edge)}
              stroke="currentColor"
              markerEnd={`url(#${markerId})`}
            />
          ))}
        </svg>
        {nodes.map(({ step, name, x, y }) => {
          const status = getStatus(step)

          return (
            <button
              key={step.id}
              type="button"
              title={name}
              aria-label={`${name}, ${status.label}`}
              aria-pressed={step.id === selectedId}
              onClick={() => onSelect(step.id)}
              style={{
                left: x,
                top: y,
                width: NODE_WIDTH,
                height: NODE_HEIGHT,
              }}
              className={clx(
                "bg-ui-bg-base transition-fg absolute flex items-center gap-x-2 rounded-md px-2.5 outline-none",
                step.id === selectedId
                  ? "shadow-borders-interactive-with-active"
                  : "shadow-borders-base hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus"
              )}
            >
              <span
                className={clx("size-2 shrink-0 rounded-xs", status.background)}
              />
              <Text
                as="span"
                size="small"
                leading="compact"
                weight="plus"
                className={clx("truncate", {
                  "text-ui-fg-muted": status.isMuted,
                })}
              >
                {name}
              </Text>
            </button>
          )
        })}
      </div>
    </div>
  )
}
