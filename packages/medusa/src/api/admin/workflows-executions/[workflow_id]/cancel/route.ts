import { HttpTypes, IWorkflowEngineService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

export const POST = async (
  req: AuthenticatedMedusaRequest<HttpTypes.AdminCancelWorkflowExecution>,
  res: MedusaResponse<HttpTypes.AdminWorkflowRunResponse>
) => {
  const workflowEngineService: IWorkflowEngineService = req.scope.resolve(
    Modules.WORKFLOW_ENGINE
  )

  const { workflow_id } = req.params
  const { transaction_id } = req.validatedBody

  const { acknowledgement, thrownError } = await workflowEngineService.cancel(
    workflow_id,
    {
      transactionId: transaction_id,
      container: req.scope,
      throwOnError: false,
      logOnError: true,
    }
  )

  if (!acknowledgement.exists) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Transaction ${transaction_id} of workflow ${workflow_id} was not found`
    )
  }
  // The execution was not cancelled, as opposed to one whose steps failed to
  // revert, which the acknowledgement reports.
  if (thrownError && !acknowledgement.hasFinished) {
    throw thrownError
  }

  return res.status(200).json({ acknowledgement })
}
