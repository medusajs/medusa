import { HttpTypes } from "@medusajs/types"
import { Badge, Text, clx } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { formatDuration, getStepTimings } from "../../../common/execution"
import { getStepName } from "../../../utils"
import { StepStatusLabel } from "./step-status"
import { useStepStatus } from "./use-step-status"

type StepsTimelineProps = {
  execution: HttpTypes.AdminWorkflowExecution
  steps: HttpTypes.AdminWorkflowExecutionStep[]
  selectedId?: string
  onSelect: (id: string) => void
  now: number
  /**
   * The names of the steps that ran another workflow.
   */
  nestedSteps: Set<string | null | undefined>
}

const ROW =
  "grid grid-cols-[minmax(0,11fr)_104px_80px_minmax(0,8fr)] items-center gap-x-3 px-3"

export const StepsTimeline = ({
  execution,
  steps,
  selectedId,
  onSelect,
  now,
  nestedSteps,
}: StepsTimelineProps) => {
  const { t } = useTranslation()
  const getStatus = useStepStatus(execution)
  const { start, end, steps: timings } = getStepTimings(execution, now)
  const total = end - start

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[640px] px-3 pt-2 pb-3">
        <div className={clx(ROW, "text-ui-fg-muted txt-compact-xsmall h-7")}>
          <span>{t("workflowExecutions.steps.step")}</span>
          <span>{t("fields.status")}</span>
          <span>{t("workflowExecutions.fields.duration")}</span>
          <span className="flex justify-between">
            <span>0</span>
            <span>{formatDuration(total / 2)}</span>
            <span>{formatDuration(total)}</span>
          </span>
        </div>
        {steps.map((step) => {
          const status = getStatus(step)
          const timing = timings.get(step.id)
          const isSelected = step.id === selectedId
          const isNested = nestedSteps.has(getStepName(step))

          return (
            <button
              key={step.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(step.id)}
              className={clx(
                ROW,
                "transition-fg focus-visible:shadow-borders-focus h-9 w-full rounded-md text-start outline-none",
                isSelected ? "bg-ui-bg-highlight" : "hover:bg-ui-bg-base-hover"
              )}
            >
              <span className="flex min-w-0 items-center gap-x-2">
                <Text
                  as="span"
                  size="small"
                  leading="compact"
                  weight="plus"
                  className={clx("truncate", {
                    "text-ui-fg-muted": status.isMuted,
                  })}
                >
                  {getStepName(step)}
                </Text>
                {(isNested || step.definition?.async) && (
                  <Badge size="2xsmall" className="shrink-0">
                    {isNested
                      ? t("workflowExecutions.steps.nested")
                      : t("workflowExecutions.steps.async")}
                  </Badge>
                )}
              </span>
              <StepStatusLabel {...status} />
              <Text
                as="span"
                size="xsmall"
                leading="compact"
                className="text-ui-fg-subtle"
              >
                {timing ? formatDuration(timing.end - timing.start) : ""}
              </Text>
              <span
                dir="ltr"
                className="bg-ui-bg-component-hover relative h-2 overflow-hidden rounded-full"
              >
                {timing && (
                  <span
                    className={clx(
                      "absolute inset-y-0 min-w-[3px] rounded-full",
                      status.background
                    )}
                    style={{
                      left: `min(${timing.left}%, calc(100% - 3px))`,
                      width: `${timing.width}%`,
                    }}
                  />
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
