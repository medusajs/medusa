export interface MedusaPaymentsOptions {
  /**
   * The Medusa Cloud key. Without it, the provider sends a Medusa OIDC token
   * from `@medusajs/oidc`.
   */
  api_key?: string
  /**
   * The webhook secret used to verify webhooks. Required with `api_key`.
   */
  webhook_secret?: string
  /**
   * The endpoint to use for the payments
   */
  endpoint: string
  /**
   * The handle of the cloud environment. Required with `api_key`; a Medusa
   * OIDC token names the environment.
   */
  environment_handle?: string
  /**
   * The handle of the Medusa Payments account the provider processes payments with
   */
  payment_account: string
}
