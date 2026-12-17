import { ChangeActionType } from "@medusajs/framework/utils"

type ActionLike = {
  action?: string
  details?: Record<string, unknown> | null
}

/**
 * Removes the transfer token from the given order change actions. The token
 * lets a customer accept an order transfer, so it's only meant for the
 * customer it's sent to, never for admin users.
 *
 * @param actions - The order change actions to strip the token from.
 */
export const stripOrderTransferTokens = <
  T extends ActionLike[] | null | undefined,
>(
  actions: T
): T => {
  return actions?.map((action) => {
    if (
      action.action !== ChangeActionType.TRANSFER_CUSTOMER ||
      !action.details ||
      !("token" in action.details)
    ) {
      return action
    }

    const { token, ...details } = action.details
    return { ...action, details }
  }) as T
}
