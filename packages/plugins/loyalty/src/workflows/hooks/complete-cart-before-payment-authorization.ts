import {
  StepExecutionContext,
  StepResponse,
} from "@medusajs/framework/workflows-sdk"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { IStoreCreditModuleService, PluginModule } from "../../types"
import { confirmCartCreditLinesWorkflow } from "../carts/workflows/confirm-cart-credit-lines"

;(completeCartWorkflow.hooks as any).beforePaymentAuthorization(
  async (data, stepContext) => {
    const { container, ...sharedContext } = stepContext
    const {
      input: { id: cart_id },
    } = data as { input: { id: string } }

    const transaction = await confirmCartCreditLinesWorkflow.run({
      input: { cart_id },
      container,
      context: { ...sharedContext, preventReleaseEvents: true },
    })

    const { result } = transaction

    return new StepResponse(
      result,
      (result ?? []).map((debit) => debit.id)
    )
  },
  async (
    debitIds: string[] | undefined,
    { container }: StepExecutionContext
  ) => {
    if (!debitIds?.length) {
      return
    }

    const storeCreditModuleService =
      container.resolve<IStoreCreditModuleService>(PluginModule.STORE_CREDIT)

    await storeCreditModuleService.deleteTransactions(debitIds)
  }
)
