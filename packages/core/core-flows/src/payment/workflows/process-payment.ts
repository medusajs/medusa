import type { WebhookActionResult } from "@medusajs/framework/types"
import { PaymentActions } from "@medusajs/framework/utils"
import {
  createWorkflow,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "../../common"
import { authorizePaymentSessionStep } from "../steps"
import { completeCartAfterPaymentStep } from "../steps/complete-cart-after-payment"
import { capturePaymentWorkflow } from "./capture-payment"
import { acquireLockStep, releaseLockStep } from "../../locking"

const THIRTY_SECONDS = 30
const TWO_MINUTES = 60 * 2

/**
 * The data to process a payment from a webhook action.
 */
export interface ProcessPaymentWorkflowInput extends WebhookActionResult {}

export const processPaymentWorkflowId = "process-payment-workflow"
/**
 * This workflow processes a payment to either complete its associated cart,
 * capture the payment, or authorize the payment session. It's used when a
 * [Webhook Event is received](https://docs.medusajs.com/resources/commerce-modules/payment/webhook-events).
 *
 * You can use this workflow within your own customizations or custom workflows, allowing you
 * to process a payment in your custom flows based on a webhook action.
 *
 * @example
 * const { result } = await processPaymentWorkflow(container)
 * .run({
 *   input: {
 *     action: "captured",
 *     data: {
 *       session_id: "payses_123",
 *       amount: 10
 *     }
 *   }
 * })
 *
 * @summary
 *
 * Process a payment based on a webhook event.
 */
export const processPaymentWorkflow = createWorkflow(
  processPaymentWorkflowId,
  (input: ProcessPaymentWorkflowInput) => {
    const webhookData = transform({ input }, ({ input }) => ({
      session_id: input.data?.session_id,
      amount: input.data?.amount,
    }))

    const paymentData = useQueryGraphStep({
      entity: "payment",
      fields: ["id"],
      filters: { payment_session_id: webhookData.session_id },
    }).config({
      name: "payment-query",
    })

    const paymentSessionResult = useQueryGraphStep({
      entity: "payment_session",
      fields: ["payment_collection_id"],
      filters: { id: webhookData.session_id },
    }).config({
      name: "payment-session-query",
    })

    const paymentCollectionId = transform(
      { paymentSessionResult },
      ({ paymentSessionResult }) =>
        paymentSessionResult.data[0]?.payment_collection_id
    )

    const cartPaymentCollectionResult = when(
      "cart-payment-query-when-payment-collection",
      { paymentCollectionId },
      ({ paymentCollectionId }) => !!paymentCollectionId
    ).then(() => {
      return useQueryGraphStep({
        entity: "cart_payment_collection",
        fields: ["cart_id"],
        filters: {
          payment_collection_id: paymentCollectionId,
        },
      }).config({
        name: "cart-payment-query",
      })
    })

    const cartId = transform(
      { cartPaymentCollectionResult, paymentSessionResult, input },
      ({ cartPaymentCollectionResult, paymentSessionResult, input }) => {
        // A webhook action without a session id, or with the id of a session
        // that no longer exists, cannot be tied to a specific cart. The query
        // above would otherwise resolve to an arbitrary cart (an undefined
        // filter value matches every row), so we ignore its result here to
        // avoid acting on an unrelated cart.
        if (!input.data?.session_id || !paymentSessionResult.data[0]) {
          return undefined
        }

        return cartPaymentCollectionResult?.data[0]?.cart_id
      }
    )

    const orderResult = when(
      "cart-order-query-when-cart",
      { cartId },
      ({ cartId }) => !!cartId
    ).then(() => {
      return useQueryGraphStep({
        entity: "order_cart",
        fields: ["id"],
        filters: {
          cart_id: cartId,
        },
        options: {
          isList: false,
        },
      }).config({
        name: "cart-order-query",
      })
    })

    const order = transform(
      { orderResult },
      ({ orderResult }) => orderResult?.data
    )

    const lockKey = transform(
      { cartId, paymentCollectionId, input },
      ({ cartId, paymentCollectionId, input }) =>
        input.data?.session_id ? cartId ?? paymentCollectionId : undefined
    )

    when("lock-cart-when-available", { lockKey }, ({ lockKey }) => {
      return !!lockKey
    }).then(() => {
      acquireLockStep({
        key: lockKey,
        timeout: THIRTY_SECONDS,
        ttl: TWO_MINUTES,
      })
    })

    when({ input, paymentData }, ({ input, paymentData }) => {
      return (
        !!input.data?.session_id &&
        input.action === PaymentActions.SUCCESSFUL &&
        !!paymentData.data.length
      )
    }).then(() => {
      capturePaymentWorkflow
        .runAsStep({
          input: {
            payment_id: paymentData.data[0].id,
            amount: webhookData.amount,
          },
        })
        .config({
          name: "capture-payment",
        })
    })

    const autocapturePayment = when(
      "authorize-payment-session-autocapture-condition",
      { input, paymentData },
      ({ input, paymentData }) => {
        // payment is captured with the provider but we dont't have any payment data which means we didn't call authorize yet - autocapture flow
        return (
          !!input.data?.session_id &&
          input.action === PaymentActions.SUCCESSFUL &&
          !paymentData.data.length
        )
      }
    ).then(() => {
      return authorizePaymentSessionStep({
        id: webhookData.session_id!,
        context: {},
      }).config({
        name: "authorize-payment-session-autocapture",
      })
    })

    // If the authorization is deferred (e.g. bank transfer, payment link not
    // yet confirmed), authorizePaymentSessionStep returns null and there is
    // no payment to capture yet. The `authorized` webhook action will create
    // the payment later and trigger capture through a different branch.
    when(
      "capture-payment-autocapture-condition",
      { autocapturePayment },
      ({ autocapturePayment }) => {
        return !!autocapturePayment
      }
    ).then(() => {
      capturePaymentWorkflow
        .runAsStep({
          input: {
            payment_id: autocapturePayment!.id,
            amount: webhookData.amount,
          },
        })
        .config({
          name: "capture-payment-autocapture",
        })
    })

    when(
      { input, cartId },
      ({ input, cartId }) => {
        // Authorize payment session if no Cart is linked to the payment
        // When associated with a Cart, the complete cart workflow will handle the authorization
        return (
          !cartId &&
          input.action === PaymentActions.AUTHORIZED &&
          !!input.data?.session_id
        )
      }
    ).then(() => {
      authorizePaymentSessionStep({
        id: webhookData.session_id!,
        context: {},
      }).config({
        name: "authorize-payment-session",
      })
    })

    // When an order already exists (created with pending_authorization) and the
    // payment has now been authorized via webhook, authorize the session to create
    // the Payment record.
    when(
      "authorize-existing-order",
      { input, paymentData, cartId, order },
      ({ input, paymentData, cartId, order }) => {
        return (
          !!order &&
          !paymentData.data.length &&
          !!cartId &&
          input.action === PaymentActions.AUTHORIZED &&
          !!input.data?.session_id
        )
      }
    ).then(() => {
      authorizePaymentSessionStep({
        id: webhookData.session_id!,
        context: {},
      }).config({
        name: "authorize-payment-session-deferred",
      })
    })

    // We release before the completion to prevent dead locks
    when("release-lock-cart-when-available", { lockKey }, ({ lockKey }) => {
      return !!lockKey
    }).then(() => {
      releaseLockStep({
        key: lockKey,
      })
    })

    when(
      { input, cartId, order },
      ({ input, cartId, order }) => {
        return (
          !!input.data?.session_id &&
          !!cartId &&
          !order
        )
      }
    ).then(() => {
      completeCartAfterPaymentStep({
        cart_id: cartId!,
      }).config({
        continueOnPermanentFailure: true, // Continue payment processing even if cart completion fails
      })
    })
  }
)
