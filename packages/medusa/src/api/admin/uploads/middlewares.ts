import { validateAndTransformQuery } from "@medusajs/framework"
import {
  authorize,
  MiddlewareRoute,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import multer from "multer"
import { Entities, retrieveUploadConfig } from "./query-config"
import { AdminGetUploadParams, AdminUploadPreSignedUrl } from "./validators"

// TODO: For now we keep the files in memory, as that's how they get passed to the workflows
// This will need revisiting once we are closer to prod-ready v2, since with workflows and potentially
// services on other machines using streams is not as simple as it used to be.
// Browsers send filenames in UTF-8, and they're stored as the display names of the files' assets, so multer's
// latin1 default would garble them.
const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",
})

export const adminUploadRoutesMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/admin/uploads/{*splat}",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.read,
        },
      ]),
    ],
  },
  // TODO: There is a `/protected` route in v1 that might need a bit more thought when implementing
  {
    method: ["POST"],
    matcher: "/admin/uploads",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.create,
        },
      ]),
      upload.array("files"),
      validateAndTransformQuery(AdminGetUploadParams, retrieveUploadConfig),
    ],
  },
  {
    method: ["GET"],
    matcher: "/admin/uploads/:id",
    middlewares: [
      validateAndTransformQuery(AdminGetUploadParams, retrieveUploadConfig),
    ],
  },
  {
    method: ["DELETE"],
    matcher: "/admin/uploads/:id",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.delete,
        },
      ]),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/uploads/presigned-urls",
    middlewares: [
      authorize([
        {
          resource: Entities.file,
          operation: PolicyOperation.create,
        },
      ]),
      validateAndTransformBody(AdminUploadPreSignedUrl),
    ],
  },
]
