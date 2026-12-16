import { FlagSettings } from "@medusajs/framework/feature-flags"
import { WORKFLOW_ENGINE_V2_FLAG } from "@medusajs/framework/utils"

const WorkflowEngineV2FeatureFlag: FlagSettings = {
  key: WORKFLOW_ENGINE_V2_FLAG.key,
  default_val: false,
  env_key: WORKFLOW_ENGINE_V2_FLAG.env_key,
  description:
    "Run workflows on the workflows module (@medusajs/medusa/workflows) instead of the legacy workflow engine modules",
}

export default WorkflowEngineV2FeatureFlag
