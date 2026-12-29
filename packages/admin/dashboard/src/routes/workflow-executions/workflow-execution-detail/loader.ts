import { LoaderFunctionArgs } from "react-router-dom"

import { featureFlagsQueryOptions } from "../../../hooks/api/feature-flags"
import { workflowExecutionsQueryKeys } from "../../../hooks/api/workflow-executions"
import { sdk } from "../../../lib/client"
import { queryClient } from "../../../lib/query-client"
import { EXECUTION_DETAIL_FIELDS } from "../common/execution"

const executionDetailQuery = (id: string, query?: { fields: string }) => ({
  queryKey: workflowExecutionsQueryKeys.detail(id, query),
  queryFn: async () => sdk.admin.workflowExecution.retrieve(id, {}, query),
})

export const workflowExecutionLoader = async ({
  params,
}: LoaderFunctionArgs) => {
  const flags = await queryClient.ensureQueryData(featureFlagsQueryOptions)

  return queryClient.ensureQueryData(
    executionDetailQuery(
      params.id!,
      flags.workflow_engine_v2 ? { fields: EXECUTION_DETAIL_FIELDS } : undefined
    )
  )
}
