import {
  deleteRbacPoliciesWorkflow,
  deleteRbacRolePoliciesWorkflow,
} from "@medusajs/core-flows"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  defineFileConfig,
  Modules,
} from "@medusajs/framework/utils"
import { createWorkflow, WorkflowData } from "@medusajs/framework/workflows-sdk"

const POLICY_KEY = "workflow_execution:create"

const removePoliciesWorkflow = createWorkflow(
  "remove-workflow-execution-create-policy",
  (
    input: WorkflowData<{ policy_ids: string[]; role_policy_ids: string[] }>
  ) => {
    // A policy can't be deleted while a role holds it.
    deleteRbacRolePoliciesWorkflow.runAsStep({
      input: { role_policy_ids: input.role_policy_ids },
    })
    deleteRbacPoliciesWorkflow.runAsStep({ input: { ids: input.policy_ids } })
  }
)

/**
 * Deletes the `workflow_execution:create` core policy that earlier versions
 * seeded. It guards nothing: running a workflow requires `*:*`. The RBAC
 * module no longer seeds it, so it isn't recreated on boot.
 */
export default async function removeWorkflowExecutionCreatePolicy({
  container,
}: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const rbacModule = container.resolve(Modules.RBAC)

  const policies = await rbacModule.listRbacPolicies({ key: POLICY_KEY })
  if (!policies.length) {
    return
  }
  const policyIds = policies.map((policy) => policy.id)

  const rolePolicies = await rbacModule.listRbacRolePolicies({
    policy_id: policyIds,
  })

  await removePoliciesWorkflow(container).run({
    input: {
      policy_ids: policyIds,
      role_policy_ids: rolePolicies.map(({ id }) => id),
    },
  })

  logger.info(
    `Deleted the ${POLICY_KEY} policy and detached it from ${rolePolicies.length} role(s)`
  )
}

defineFileConfig({
  isDisabled: () => !MedusaModule.isInstalled(Modules.RBAC),
})
