import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  IStoreCreditModuleService,
  ModuleVoidAccount,
  PluginModule,
} from "../../../types"

/**
 * Data for voiding one or more store credit accounts.
 */
export type VoidAccountsStepInput = ModuleVoidAccount[]

/**
 * This step voids one or more store credit accounts by debiting their remaining balance,
 * including amounts that were claimed to a customer's store credit account.
 * The step supports rollback by deleting the created transactions.
 *
 * @example
 * const data = voidAccountsStep([
 *   {
 *     account_id: "sca_123",
 *     reference: "order",
 *     reference_id: "order_123",
 *   },
 * ])
 */
export const voidAccountsStep = createStep(
  "void-accounts",
  async (input: VoidAccountsStepInput, { container }) => {
    const module = container.resolve<IStoreCreditModuleService>(
      PluginModule.STORE_CREDIT
    )

    const transactions = await module.voidAccounts(input)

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
