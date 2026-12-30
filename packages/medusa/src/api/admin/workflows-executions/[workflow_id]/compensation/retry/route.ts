import { HttpTypes, IWorkflowEngineService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminRetryWorkflowCompensation>,
  res: MedusaResponse<HttpTypes.AdminWorkflowRunResponse>
) => {
  const workflowEngineService: IWorkflowEngineService = req.scope.resolve(
    Modules.WORKFLOW_ENGINE
  )

  if (!workflowEngineService.retryCompensation) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Retrying compensations requires the workflow_engine_v2 feature flag"
    )
  }

  const { acknowledgement } = await workflowEngineService.retryCompensation(
    req.params.workflow_id,
    {
      transactionId: req.validatedBody.transaction_id,
      throwOnError: false,
      logOnError: true,
    }
  )

  return res.status(200).json({ acknowledgement })
}
