import type { BigNumberInput, PaymentDTO } from "@medusajs/framework/types"
import { PaymentEvents } from "@medusajs/framework/utils"
import {
  WorkflowData,
  WorkflowResponse,
  createHook,
  createWorkflow,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep, useRemoteQueryStep } from "../../common"
import { addOrderTransactionStep } from "../../order/steps/add-order-transaction"
import { capturePaymentStep } from "../steps/capture-payment"

/**
 * The data to capture a payment.
 */
export type CapturePaymentWorkflowInput = {
  /**
   * The ID of the payment to capture.
   */
  payment_id: string
  /**
   * The ID of the user that captured the payment.
   */
  captured_by?: string
  /**
   * The amount to capture. If not provided, the full payment amount will be captured.
   */
  amount?: BigNumberInput
}

export const capturePaymentWorkflowId = "capture-payment-workflow"
/**
 * This workflow captures a payment. It's used by the
 * [Capture Payment Admin API Route](https://docs.medusajs.com/api/admin/payments/capture-payment).
 *
 * You can use this workflow within your own customizations or custom workflows, allowing you
 * to capture a payment in your custom flows.
 *
 * @example
 * const { result } = await capturePaymentWorkflow(container)
 * .run({
 *   input: {
 *     payment_id: "pay_123"
 *   }
 * })
 *
 * @summary
 *
 * Capture a payment.
 *
 * @property hooks.paymentCaptured - This hook is executed after the payment is captured, within
 * the workflow's transaction. You can consume this hook to perform custom actions on the captured
 * payment, and they're rolled back with the workflow if a later step fails.
 */
export const capturePaymentWorkflow = createWorkflow(
  capturePaymentWorkflowId,
  (input: WorkflowData<CapturePaymentWorkflowInput>) => {
    const payment = capturePaymentStep(input)

    const orderPayment = useRemoteQueryStep({
      entry_point: "order_payment_collection",
      fields: ["order.id"],
      variables: { payment_collection_id: payment.payment_collection_id },
      list: false,
    })

    when({ orderPayment }, ({ orderPayment }) => {
      return !!orderPayment?.order?.id
    }).then(() => {
      const orderTransactionData = transform(
        { input, payment, orderPayment },
        ({ input, payment, orderPayment }) => {
          return payment.captures?.map((capture) => {
            return {
              order_id: orderPayment.order.id,
              amount: input.amount ?? capture.raw_amount ?? capture.amount,
              currency_code: payment.currency_code,
              reference_id: capture.id,
              reference: "capture",
            }
          })
        }
      )

      addOrderTransactionStep(orderTransactionData)
    })

    emitEventStep({
      eventName: PaymentEvents.CAPTURED,
      data: { id: payment.id },
    })

    const paymentCaptured = createHook("paymentCaptured", {
      payment,
      order_id: transform(
        { orderPayment },
        ({ orderPayment }) => orderPayment?.order?.id ?? null
      ),
      amount: transform({ input }, ({ input }) => input.amount ?? null),
    })

    return new WorkflowResponse(payment, {
      hooks: [paymentCaptured],
    })
  }
)
