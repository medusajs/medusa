import { HttpTypes, IWorkflowEngineService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminWorkflowJobListResponse>
) => {
  const workflowEngineService: IWorkflowEngineService = req.scope.resolve(
    Modules.WORKFLOW_ENGINE
  )

  if (!workflowEngineService.listWorkflowJobs) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Listing jobs requires the workflow_engine_v2 feature flag"
    )
  }

  const jobs = await workflowEngineService.listWorkflowJobs()

  res.json({ workflow_jobs: jobs, count: jobs.length })
}
