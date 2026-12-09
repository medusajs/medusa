import { isTruthy } from "../common/is-truthy"
import { WORKFLOW_ENGINE_V2_FLAG } from "../modules-sdk/definition"
import { FeatureFlag } from "./flag-router"

/**
 * Whether the "workflow_engine_v2" feature flag is on. Its environment
 * variable takes precedence. Pass the config's `featureFlags` to read the flag
 * before the feature flags are loaded.
 */
export function isWorkflowEngineV2Enabled(
  featureFlags?: Record<string, unknown>
): boolean {
  const fromEnv = process.env[WORKFLOW_ENGINE_V2_FLAG.env_key]
  if (fromEnv !== undefined) {
    return isTruthy(fromEnv)
  }
  if (featureFlags) {
    return isTruthy(featureFlags[WORKFLOW_ENGINE_V2_FLAG.key] as any)
  }
  return FeatureFlag.isFeatureEnabled(WORKFLOW_ENGINE_V2_FLAG.key)
}
