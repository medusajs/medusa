import { HttpTypes } from "@medusajs/types"
import { Text } from "@medusajs/ui"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { useDate } from "../../../../../hooks/use-date"
import {
  EXECUTIONS_PATH,
  formatDuration,
  getDuration,
  getStepDeadline,
  getStepError,
  toTime,
} from "../../../common/execution"
import { JsonBlock } from "../../../common/json-block"
import { getStepName } from "../../../utils"
import { StepStatusLabel } from "./step-status"
import { useStepStatus } from "./use-step-status"

type StepInspectorProps = {
  execution: HttpTypes.AdminWorkflowExecution
  step: HttpTypes.AdminWorkflowExecutionStep
  /**
   * The executions that the step started.
   */
  nested: HttpTypes.AdminWorkflowExecution[]
  now: number
}

type Definition = {
  maxRetries?: number
  noCompensation?: boolean
}

export const StepInspector = ({
  execution,
  step,
  nested,
  now,
}: StepInspectorProps) => {
  const { t } = useTranslation()
  const { getFullDate } = useDate()
  const status = useStepStatus(execution)(step)

  const name = getStepName(step)
  const definition = (step.definition ?? {}) as Definition
  const response = execution.context?.data?.invoke?.[name]?.output as
    { output?: unknown; compensateInput?: unknown } | undefined
  const error = getStepError(execution, step)
  const revertError = getStepError(execution, step, "compensate")
  const deadline = step.status === "waiting" ? getStepDeadline(step) : null
  const date = (ms: number) =>
    getFullDate({ date: new Date(ms), includeTime: true })

  const facts: [string, ReactNode][] = []
  if (step.startedAt) {
    facts.push(
      [t("workflowExecutions.fields.started"), date(step.startedAt)],
      [
        t("workflowExecutions.fields.duration"),
        formatDuration(
          getDuration(
            step.startedAt,
            step.finishedAt ?? toTime(execution.finished_at),
            now
          )
        ),
      ]
    )
  }
  if (deadline) {
    facts.push([t("workflowExecutions.steps.timesOut"), date(deadline)])
  }
  facts.push([t("workflowExecutions.steps.attempts"), step.attempts ?? 0])
  facts.push([
    t("workflowExecutions.steps.maxRetries"),
    definition.maxRetries || t("workflowExecutions.steps.none"),
  ])
  if (definition.noCompensation !== undefined) {
    facts.push([
      t("workflowExecutions.steps.revertible"),
      definition.noCompensation
        ? t("workflowExecutions.steps.no")
        : t("workflowExecutions.steps.yes"),
    ])
  }
  nested.forEach((child) =>
    facts.push([
      t("workflowExecutions.steps.nestedExecution"),
      <Link
        key={child.id}
        to={`${EXECUTIONS_PATH}/${child.id}`}
        className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover break-all"
      >
        {t("workflowExecutions.steps.viewExecution", {
          name: child.workflow_id,
        })}
      </Link>,
    ])
  )

  const toText = (e?: { message?: string; stack?: string }) =>
    e?.stack ?? e?.message
  const blocks: [string, unknown][] = [
    [
      t("workflowExecutions.steps.revertError"),
      step.status === "compensation_failed" ? toText(revertError) : undefined,
    ],
    [
      t("workflowExecutions.steps.error"),
      step.error_message ? (toText(error) ?? step.error_message) : undefined,
    ],
    [t("workflowExecutions.steps.output"), response?.output],
    [
      t("workflowExecutions.steps.revertInput"),
      definition.noCompensation ? undefined : response?.compensateInput,
    ],
  ]

  return (
    <aside
      aria-label={t("workflowExecutions.steps.selected")}
      className="flex min-w-0 flex-col gap-y-4 px-6 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text leading="compact" weight="plus" className="break-all">
          {name}
        </Text>
        <StepStatusLabel {...status} />
      </div>
      <dl className="flex flex-col gap-y-2">
        {facts.map(([label, value], index) => (
          <div
            key={index}
            className="txt-compact-small flex justify-between gap-x-4"
          >
            <dt className="text-ui-fg-subtle shrink-0">{label}</dt>
            <dd className="text-end">{value}</dd>
          </div>
        ))}
      </dl>
      {blocks.map(
        ([title, value]) =>
          value !== undefined &&
          value !== null && (
            <JsonBlock key={title} title={title} value={value} />
          )
      )}
    </aside>
  )
}
