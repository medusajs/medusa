import { CORE_POLICY_RESOURCES } from "@medusajs/framework/types"
import { buildPolicies } from "@medusajs/framework/utils"

/**
 * Core `(resource, operation)` pairs that guard nothing, so they are not
 * seeded. Running a workflow requires `*:*`, so `workflow_execution:create`
 * would only suggest a grant that has no effect. Events are emitted by the
 * application, never through the API, and their payloads can only be read.
 * Carts and account holders have no admin routes; they are only read through
 * relations of other resources.
 */
export const EXCLUDED_CORE_POLICY_KEYS = new Set([
  "workflow_execution:create",
  "event:create",
  "event_payload:create",
  "event_payload:update",
  "event_payload:delete",
  "cart:create",
  "cart:update",
  "cart:delete",
  "account_holder:create",
  "account_holder:update",
  "account_holder:delete",
])

/**
 * The fully expanded core policy list, one policy per
 * `(core resource, core operation)` pair, minus
 * {@link EXCLUDED_CORE_POLICY_KEYS}. Keys, names and descriptions are derived
 * deterministically so that re-running the sync against a database seeded by
 * an earlier Medusa version is a no-op.
 */
export const CORE_POLICY_DEFINITIONS = buildPolicies({
  resource: CORE_POLICY_RESOURCES,
}).filter((policy) => !EXCLUDED_CORE_POLICY_KEYS.has(policy.key))
