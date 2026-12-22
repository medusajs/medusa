import { authorize, MiddlewareRoute } from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"

export const adminWorkflowJobsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/workflow-jobs",
    middlewares: [
      authorize([
        { resource: "workflow_execution", operation: PolicyOperation.read },
      ]),
    ],
  },
]
