import { createProject, Project } from "./project.js"

export const API_PATH = "packages/medusa/src/api"
export const OAS_PATH = "www/utils/generated/oas-output"

export const HTTP_TYPES = `
export interface MedusaRequest<Body = unknown, Query = Record<string, unknown>> {
  validatedBody: Body
  validatedQuery: Query
}
export interface AuthenticatedMedusaRequest<Body = unknown, Query = Record<string, unknown>>
  extends MedusaRequest<Body, Query> {
  auth: string
}
export interface MedusaResponse<Data = unknown> {
  json: (data: Data) => void
  status: (code: number) => MedusaResponse<Data>
  sendStatus: (code: number) => void
}
`

export const PRODUCT_ROUTE = `
import { createProductsWorkflow } from "@medusajs/core-flows"
import { AuthenticatedMedusaRequest, MedusaResponse } from "../../http"

export interface AdminProduct {
  id: string
  /** The product's display title. */
  title: string
  created_at: Date
}

export interface AdminCreateProduct {
  title: string
  handle?: string
}

export interface AdminProductParams {
  limit?: number
  q?: string
}

export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, AdminProductParams>,
  res: MedusaResponse<{ products: AdminProduct[] }>
) => {
  res.json({ products: [] })
}

/**
 * @since 2.1.0
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<AdminCreateProduct>,
  res: MedusaResponse<{ product: AdminProduct }>
) => {
  await createProductsWorkflow(req).run()
  res.status(201).json({ product: {} as AdminProduct })
}
`

/**
 * Create a temporary monorepo with an admin API route.
 */
export function createApiProject(files: Record<string, string> = {}): Project {
  return createProject({
    [`${API_PATH}/http.ts`]: HTTP_TYPES,
    [`${API_PATH}/admin/products/route.ts`]: PRODUCT_ROUTE,
    ...files,
  })
}
