import { HttpTypes } from "@medusajs/types"
import { Container, Heading } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { JsonBlock } from "../../../common/json-block"

export const WorkflowExecutionPayloadSection = ({
  execution,
}: {
  execution: HttpTypes.AdminWorkflowExecution
}) => {
  const { t } = useTranslation()

  const sections = [
    {
      title: t("workflowExecutions.inputTitle"),
      value: execution.context?.data?.payload,
    },
    { title: t("workflowExecutions.resultTitle"), value: execution.result },
  ].filter(({ value }) => value !== undefined && value !== null)

  if (!sections.length) {
    return null
  }

  return (
    <div className="flex flex-col gap-3 xl:flex-row">
      {sections.map(({ title, value }) => (
        <Container
          key={title}
          className="flex min-w-0 flex-1 flex-col gap-y-3 px-6 py-4"
        >
          <Heading level="h2">{title}</Heading>
          <JsonBlock value={value} />
        </Container>
      ))}
    </div>
  )
}
