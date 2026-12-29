import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  IStoreCreditModuleService,
  ModuleClaimAccount,
  PluginModule,
} from "../../../types"

/**
 * Data for claiming a store credit account.
 */
export type ClaimAccountStepInput = ModuleClaimAccount

/**
 * This step claims a store credit account by moving an amount from it to the claimant's
 * store credit account. The step supports rollback by deleting the created transactions.
 *
 * @example
 * const data = claimAccountStep({
 *   account_id: "sca_123",
 *   claimant_account_id: "sca_456",
 *   amount: 50,
 * })
 */
export const claimAccountStep = createStep(
  "claim-account",
  async (input: ClaimAccountStepInput, { container }) => {
    const module = container.resolve<IStoreCreditModuleService>(
      PluginModule.STORE_CREDIT
    )

    const transactions = await module.claimAccount(input)

    return new StepResponse(
      transactions,
      transactions.map((t) => t.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }

    const module = container.resolve<IStoreCreditModuleService>(
      PluginModule.STORE_CREDIT
    )

    await module.deleteTransactions(ids)
  }
)
