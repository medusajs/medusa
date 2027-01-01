import { createHash } from "crypto"
import type { InviteWorkflow, UserDTO } from "@medusajs/framework/types"
import { InviteWorkflowEvents } from "@medusajs/framework/utils"
import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
  parallelize,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { setAuthAppMetadataStep } from "../../auth"
import { emitEventStep } from "../../common/steps/emit-event"
import { acquireLockStep, releaseLockStep } from "../../locking"
import {
  deleteRoleAssignmentsStep,
  getRoleAssignmentsStep,
} from "../../rbac/steps"
import { createUsersWorkflow } from "../../user"
import { deleteInvitesStep, getInviteRolesStep } from "../steps"
import { validateTokenStep } from "../steps/validate-token"

export const acceptInviteWorkflowId = "accept-invite-workflow"
/**
 * This workflow accepts an invite and creates a user. It's used by the
 * [Accept Invite Admin API Route](https://docs.medusajs.com/api/admin/invites/accept-invite).
 *
 * The workflow throws an error if the specified token is not valid. Also, the workflow
 * requires an auth identity to be created previously. You can create an auth identity
 * using the [Retrieve Registration JWT Token API Route](https://docs.medusajs.com/api/admin/auth/retrieve-registration-jwt-token).
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * accept invites within your custom flows.
 *
 * @example
 * const { result } = await acceptInviteWorkflow(container)
 * .run({
 *   input: {
 *     invite_token: "sk_123",
 *     auth_identity_id: "au_123",
 *     user: {
 *       email: "example@gmail.com",
 *       first_name: "John",
 *       last_name: "Doe",
 *     }
 *   }
 * })
 *
 * @summary
 *
 * Accept invite and create user with roles.
 */
export const acceptInviteWorkflow = createWorkflow(
  acceptInviteWorkflowId,
  (
    input: WorkflowData<InviteWorkflow.AcceptInviteWorkflowInputDTO>
  ): WorkflowResponse<UserDTO[]> => {
    const lockKey = transform(
      { input },
      ({ input }) =>
        `accept-invite:${createHash("sha256")
          .update(input.invite_token)
          .digest("hex")}`
    )

    acquireLockStep({
      key: lockKey,
      timeout: 2,
      ttl: 10,
      executeOnSubWorkflow: true,
    })

    const invite = validateTokenStep(input.invite_token)

    // Get roles associated with the invite
    const inviteRoles = getInviteRolesStep({ invite_id: invite.id })

    const createUserInput = transform(
      { input, invite, inviteRoles },
      ({ input, invite, inviteRoles }) => {
        return [
          {
            ...input.user,
            email: input.user.email ?? invite.email,
            roles: inviteRoles,
          },
        ]
      }
    )

    const users = createUsersWorkflow.runAsStep({
      input: {
        users: createUserInput,
      },
    })

    const authUserInput = transform({ input, users }, ({ input, users }) => {
      const createdUser = users[0]

      return {
        authIdentityId: input.auth_identity_id,
        actorType: "user",
        value: createdUser.id,
      }
    })

    // The created user's role assignments are created by createUsersWorkflow
    // from the invite's roles. Transfer completes by removing the invite's own
    // assignments once the user has been created.
    const roleAssignments = getRoleAssignmentsStep({
      reference: "invite",
      reference_id: [invite.id],
    })
    const roleAssignmentIdsToDelete = transform(
      { roleAssignments },
      ({ roleAssignments }) =>
        roleAssignments.map((assignment) => assignment.id)
    )

    parallelize(
      setAuthAppMetadataStep(authUserInput),
      deleteInvitesStep([invite.id]),
      deleteRoleAssignmentsStep({ id: roleAssignmentIdsToDelete }),
      emitEventStep({
        eventName: InviteWorkflowEvents.ACCEPTED,
        data: { id: invite.id },
      })
    )

    releaseLockStep({
      key: lockKey,
      executeOnSubWorkflow: true,
    })

    return new WorkflowResponse(users)
  }
)
