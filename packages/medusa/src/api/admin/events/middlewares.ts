import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import { authorize, MiddlewareRoute } from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import * as QueryConfig from "./query-config"
import {
  AdminDiscardFailedEvents,
  AdminGetDeliveredEventsParams,
  AdminGetFailedEventsParams,
  AdminGetQueuedEventsParams,
  AdminRetryFailedEvents,
} from "./validators"

const readEvents = authorize({
  resource: "event",
  operation: PolicyOperation.read,
})

export const adminEventRoutesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/events/summary",
    middlewares: [readEvents],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/subscribers",
    middlewares: [readEvents],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/queue",
    middlewares: [
      readEvents,
      validateAndTransformQuery(
        AdminGetQueuedEventsParams,
        QueryConfig.listQueuedTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/failed",
    middlewares: [
      readEvents,
      validateAndTransformQuery(
        AdminGetFailedEventsParams,
        QueryConfig.listFailedTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/events/failed/retry",
    audit: {
      action: "event.retry",
      resource: () => ({ type: "event" }),
      requestData: (req) => req.body as Record<string, unknown>,
      responseData: (_req, body) => body,
    },
    middlewares: [
      authorize({ resource: "event", operation: PolicyOperation.update }),
      validateAndTransformBody(AdminRetryFailedEvents),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/events/failed/retry/preview",
    audit: false,
    middlewares: [readEvents, validateAndTransformBody(AdminRetryFailedEvents)],
  },
  {
    method: ["POST"],
    matcher: "/admin/events/failed/discard",
    audit: {
      action: "event.discard",
      resource: () => ({ type: "event" }),
      requestData: (req) => req.body as Record<string, unknown>,
    },
    middlewares: [
      authorize({ resource: "event", operation: PolicyOperation.delete }),
      validateAndTransformBody(AdminDiscardFailedEvents),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/failed/:id",
    middlewares: [readEvents],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/failed/:id/payload",
    // Payloads can hold secrets, so who read one is recorded.
    audit: {
      action: "event.reveal_payload",
      resource: (req) => ({ type: "event", id: req.params.id }),
    },
    middlewares: [
      readEvents,
      authorize({ resource: "event_payload", operation: PolicyOperation.read }),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/delivered",
    middlewares: [
      readEvents,
      validateAndTransformQuery(
        AdminGetDeliveredEventsParams,
        QueryConfig.listDeliveredTransformQueryConfig
      ),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/delivered/:id",
    middlewares: [readEvents],
  },
  {
    method: ["GET"],
    matcher: "/admin/events/delivered/:id/payload",
    audit: {
      action: "event.reveal_payload",
      resource: (req) => ({ type: "event", id: req.params.id }),
    },
    middlewares: [
      readEvents,
      authorize({ resource: "event_payload", operation: PolicyOperation.read }),
    ],
  },
]
