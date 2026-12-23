import { HttpTypes } from "@medusajs/types"
import { useTranslation } from "react-i18next"
import { getDisplayStatus } from "../../../common/execution"
import {
  STATUS_BACKGROUND,
  STEP_STATUS_COLOR,
  isInProgress,
} from "../../../common/status"

type Execution = HttpTypes.AdminWorkflowExecution
type Step = HttpTypes.AdminWorkflowExecutionStep

/**
 * Whether the execution stopped or started reverting before the step ran.
 */
const isNotReached = (execution: Execution, step: Step) =>
  step.status === "pending" &&
  (execution.status === "compensating" || !isInProgress(execution.status))

export const useStepStatus = (execution: Execution) => {
  const { t } = useTranslation()

  return (step: Step) => {
    const status = getDisplayStatus(step)
    return {
      label: t(
        `workflowExecutions.stepStatus.${
          isNotReached(execution, step) ? "not_reached" : status
        }`
      ),
      background: STATUS_BACKGROUND[STEP_STATUS_COLOR[status]],
      isMuted: status === "pending" || status === "skipped",
    }
  }
}
