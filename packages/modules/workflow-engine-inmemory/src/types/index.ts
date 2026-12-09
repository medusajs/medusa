import { ContainerLike } from "@medusajs/framework"
import { Logger } from "@medusajs/framework/types"
import { LegacyWorkflowsSdk } from "@medusajs/framework/workflows-sdk"

type FlowCancelOptions = LegacyWorkflowsSdk.FlowCancelOptions

export type InitializeModuleInjectableDependencies = {
  logger?: Logger
}

export type WorkflowOrchestratorCancelOptions = Omit<
  FlowCancelOptions,
  "transaction" | "transactionId" | "container"
> & {
  transactionId: string
  container?: ContainerLike
}
