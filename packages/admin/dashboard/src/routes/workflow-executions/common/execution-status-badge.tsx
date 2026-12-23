import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { EXECUTION_STATUS_COLOR, ExecutionStatus } from "./status"

export const ExecutionStatusBadge = ({
  status,
}: {
  status: ExecutionStatus
}) => {
  const { t } = useTranslation()

  return (
    <StatusBadge color={EXECUTION_STATUS_COLOR[status]} className="text-nowrap">
      {t(`workflowExecutions.status.${status}`)}
    </StatusBadge>
  )
}
