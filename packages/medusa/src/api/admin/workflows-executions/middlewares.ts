import * as QueryConfig from "./query-config"
import { Entities } from "./query-config"

import {
  AdminCancelWorkflowExecution,
  AdminCreateWorkflowsAsyncResponse,
  AdminCreateWorkflowsRun,
  AdminGetWorkflowExecutionDetailsParams,
  AdminGetWorkflowExecutionsParams,
  AdminRetryWorkflowCompensation,
} from "./validators"

import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import { authorize, MiddlewareRoute } from "@medusajs/framework/http"
import { PolicyOperation, WILDCARD } from "@medusajs/framework/utils"

export const adminWorkflowsExecutionsMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/admin/workflows-executions/{*splat}",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/workflows-executions",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.read,
        },
      ]),
      validateAndTransformQuery(
        AdminGetWorkflowExecutionsParams,
        QueryConfig.listTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/workflows-executions/:id",
    middlewares: [
      validateAndTransformQuery(
        AdminGetWorkflowExecutionDetailsParams,
        QueryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/workflows-executions/:workflow_id/:transaction_id",
    middlewares: [
      validateAndTransformQuery(
        AdminGetWorkflowExecutionDetailsParams,
        QueryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/workflows-executions/:workflow_id/run",
    middlewares: [
      // Running a workflow executes any registered workflow with any input,
      // bypassing the guards of the routes that normally run it, so only the
      // super admin grant allows it.
      authorize([{ resource: WILDCARD, operation: WILDCARD }]),
      validateAndTransformBody(AdminCreateWorkflowsRun),
    ],
  },
  {
    method: ["POST"],

    matcher: "/admin/workflows-executions/:workflow_id/steps/success",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminCreateWorkflowsAsyncResponse),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/workflows-executions/:workflow_id/steps/failure",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminCreateWorkflowsAsyncResponse),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/workflows-executions/:workflow_id/cancel",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminCancelWorkflowExecution),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/workflows-executions/:workflow_id/compensation/retry",
    middlewares: [
      authorize([
        {
          resource: Entities.workflow_execution,
          operation: PolicyOperation.update,
        },
      ]),
      validateAndTransformBody(AdminRetryWorkflowCompensation),
    ],
  },
]
