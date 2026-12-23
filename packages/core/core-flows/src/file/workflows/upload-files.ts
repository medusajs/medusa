import type { FileDTO } from "@medusajs/framework/types"
import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { uploadFilesStep } from "../steps"

/**
 * The data to upload files.
 */
export type UploadFilesWorkflowInput = {
  /**
   * The files to upload.
   */
  files: {
    /**
     * The name of the file.
     */
    filename: string
    /**
     * The MIME type of the file.
     *
     * @example
     * img/jpg
     */
    mimeType: string
    /**
     * The content of the file. For images, for example,
     * use base64 string. For CSV files, use the CSV content.
     */
    content: string
    /**
     * The access level of the file. Use `public` for the file that
     * can be accessed by anyone. For example, for images that are displayed
     * on the storefront. Use `private` for files that are only accessible
     * by authenticated users. For example, for CSV files used to
     * import data.
     */
    access: "public" | "private"
    /**
     * The alternative text that describes the file. It's stored in the file's asset.
     *
     * @since 2.26.0
     */
    alt_text?: string | null
    /**
     * Custom data in key-value pairs. It's stored in the file's asset.
     *
     * @since 2.26.0
     */
    metadata?: Record<string, unknown> | null
    /**
     * Whether to record the file as an asset. Defaults to `true`. Pass `false` for
     * temporary files.
     *
     * @since 2.26.0
     */
    track?: boolean
  }[]
}

export const uploadFilesWorkflowId = "upload-files"
/**
 * This workflow uploads one or more files using the installed
 * [File Module Provider](https://docs.medusajs.com/resources/infrastructure-modules/file). The workflow is used by the
 * [Upload Files Admin API Route](https://docs.medusajs.com/api/admin/uploads/upload-files).
 *
 * Each file is recorded as an asset, which is returned in the file's `asset` property. To upload a temporary file
 * without recording it, set its `track` property to `false`.
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * upload files within your custom flows.
 *
 * @example
 * const { result } = await uploadFilesWorkflow(container)
 * .run({
 *   input: {
 *     files: [
 *       {
 *         filename: "test.jpg",
 *         mimeType: "img/jpg",
 *         content: "base64-string",
 *         access: "public"
 *       }
 *     ]
 *   }
 * })
 *
 * @summary
 *
 * Upload files using the installed File Module Provider.
 */
export const uploadFilesWorkflow = createWorkflow(
  uploadFilesWorkflowId,
  (
    input: WorkflowData<UploadFilesWorkflowInput>
  ): WorkflowResponse<FileDTO[]> => {
    return new WorkflowResponse(uploadFilesStep(input))
  }
)
