import { randomUUID } from "crypto"
import {
  AccountHolderDTO,
  CustomerDTO,
  PaymentSessionDTO,
} from "@medusajs/framework/types"
import { isPresent, Modules } from "@medusajs/framework/utils"
import {
  createWorkflow,
  transform,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  createRemoteLinkStep,
  useQueryGraphStep,
  useRemoteQueryStep,
} from "../../common"
import { acquireLockStep, releaseLockStep } from "../../locking"
import {
  createPaymentAccountHolderStep,
  createPaymentSessionStep,
  replacePaymentAccountHolderStep,
  tryCreatePaymentSessionStep,
  validatePaymentProviderInRegionStep,
  validatePaymentSessionsDeletableStep,
} from "../steps"
import { deletePaymentSessionsWorkflow } from "./delete-payment-sessions"

/**
 * The data to create payment sessions.
 */
export interface CreatePaymentSessionsWorkflowInput {
  /**
   * The ID of the payment collection to create payment sessions for.
   */
  payment_collection_id: string
  /**
   * The ID of the payment provider that the payment sessions are associated with.
   * This provider is used to later process the payment sessions and their payments.
   */
  provider_id: string
  /**
   * The ID of the customer that the payment session should be associated with.
   */
  customer_id?: string
  /**
   * Custom data relevant for the payment provider to process the payment session.
   * Learn more in [this documentation](https://docs.medusajs.com/resources/commerce-modules/payment/payment-session#data-property).
   */
  data?: Record<string, unknown>

  /**
   * Additional context that's useful for the payment provider to process the payment session.
   * Currently all of the context is calculated within the workflow.
   */
  context?: Record<string, unknown>
}

export const createPaymentSessionsWorkflowId = "create-payment-sessions"
/**
 * This workflow creates payment sessions. It's used by the
 * [Initialize Payment Session Store API Route](https://docs.medusajs.com/api/store/payment-collections/initialize-payment-session).
 *
 * You can use this workflow within your own customizations or custom workflows, allowing you
 * to create payment sessions in your custom flows.
 *
 * @example
 * const { result } = await createPaymentSessionsWorkflow(container)
 * .run({
 *   input: {
 *     payment_collection_id: "paycol_123",
 *     provider_id: "pp_system"
 *   }
 * })
 *
 * @summary
 *
 * Create payment sessions.
 */
export const createPaymentSessionsWorkflow = createWorkflow(
  createPaymentSessionsWorkflowId,
  (
    input: WorkflowData<CreatePaymentSessionsWorkflowInput>
  ): WorkflowResponse<PaymentSessionDTO> => {
    const { data: cartPaymentCollections } = useQueryGraphStep({
      entity: "cart_payment_collection",
      fields: ["cart_id"],
      filters: { payment_collection_id: input.payment_collection_id },
    }).config({ name: "get-cart-payment-collection" })

    // Cart workflows that change the cart's total refresh the payment collection's amount
    // and delete its sessions while holding the cart's lock. Holding the same lock while
    // reading the amount and creating the session keeps a session from being created
    // with an amount that a concurrent cart update made stale. Payment collections without
    // a cart, such as an order's, are locked by their ID
    const lock = transform(
      { cartPaymentCollections, input },
      ({ cartPaymentCollections, input }) => ({
        key: cartPaymentCollections[0]?.cart_id ?? input.payment_collection_id,
        ownerId: `create-payment-sessions:${randomUUID()}`,
      })
    )

    acquireLockStep({
      key: lock.key,
      ownerId: lock.ownerId,
      timeout: 5,
      ttl: 10,
    })

    const paymentCollection = useRemoteQueryStep({
      entry_point: "payment_collection",
      fields: [
        "id",
        "amount",
        "currency_code",
        "payment_sessions.*",
        "payment_sessions.payment.id",
        "payment_sessions.payment.canceled_at",
        "payment_sessions.payment.captured_at",
        "payment_sessions.payment.amount",
        "payment_sessions.payment.raw_amount",
        "payment_sessions.payment.refunds.raw_amount",
      ],
      variables: { id: input.payment_collection_id },
      list: false,
      throw_if_key_not_found: true,
    }).config({ name: "get-payment-collection" })

    validatePaymentProviderInRegionStep({
      payment_collection_id: input.payment_collection_id,
      provider_id: input.provider_id,
    })

    validatePaymentSessionsDeletableStep({
      payment_sessions: paymentCollection.payment_sessions,
    })

    const { paymentCustomer, accountHolder, existingAccountHolder } = when(
      "customer-id-exists",
      { input },
      (data) => {
        return !!data.input.customer_id
      }
    ).then(() => {
      const customer: CustomerDTO & { account_holders?: AccountHolderDTO[] } =
        useRemoteQueryStep({
          entry_point: "customer",
          fields: [
            "id",
            "email",
            "company_name",
            "first_name",
            "last_name",
            "phone",
            "addresses.*",
            "account_holders.*",
            "metadata",
          ],
          variables: { id: input.customer_id },
          list: false,
        }).config({ name: "get-customer" })

      const paymentCustomer = transform({ customer }, (data) => {
        return {
          ...data.customer,
          billing_address:
            data.customer.addresses?.find((a) => a.is_default_billing) ??
            data.customer.addresses?.[0],
        }
      })

      const existingAccountHolder = transform({ customer, input }, (data) => {
        return (data.customer.account_holders ?? []).find(
          (ac) => ac?.provider_id === data.input.provider_id
        )
      })

      const accountHolderInput = transform(
        { existingAccountHolder, input, paymentCustomer },
        (data) => {
          return {
            provider_id: data.input.provider_id,
            context: {
              // The module is idempotent, so if there already is a linked account holder, the module will simply return it back.
              account_holder: data.existingAccountHolder,
              customer: data.paymentCustomer,
            },
          }
        }
      )

      const accountHolder = createPaymentAccountHolderStep(
        accountHolderInput
      ).config({
        noCompensation: true,
      })

      return { paymentCustomer, accountHolder, existingAccountHolder }
    })

    when(
      "account-holder-created",
      { paymentCustomer, accountHolder, input, existingAccountHolder },
      ({ existingAccountHolder, accountHolder }) => {
        return !isPresent(existingAccountHolder) && isPresent(accountHolder)
      }
    ).then(() => {
      createRemoteLinkStep([
        {
          [Modules.CUSTOMER]: {
            customer_id: paymentCustomer.id,
          },
          [Modules.PAYMENT]: {
            account_holder_id: accountHolder.id,
          },
        },
      ]).config({
        noCompensation: true,
      })
    })

    const paymentSessionInput = transform(
      { paymentCollection, paymentCustomer, accountHolder, input },
      (data) => {
        return {
          payment_collection_id: data.input.payment_collection_id,
          provider_id: data.input.provider_id,
          data: data.input.data,
          context: {
            ...data.input.context,
            customer: data.paymentCustomer,
            account_holder: data.accountHolder,
          },
          amount: data.paymentCollection.amount,
          currency_code: data.paymentCollection.currency_code,
        }
      }
    )

    const deletePaymentSessionInput = transform(
      { paymentCollection },
      (data) => {
        return {
          ids:
            data.paymentCollection?.payment_sessions?.map((ps) => ps.id) || [],
        }
      }
    )

    // Note: We are deleting an existing active session before creating a new one
    // for a payment collection as we don't support split payments at the moment.
    // When we are ready to accept split payments, this along with other workflows
    // need to be handled correctly
    deletePaymentSessionsWorkflow.runAsStep({
      input: deletePaymentSessionInput,
    })

    const attempt = tryCreatePaymentSessionStep(paymentSessionInput)

    // The provider can lose an account holder, eg. when the database was copied from a setup that uses another
    // provider account. The account holder is then replaced, and the payment session is created with it.
    const retried = when(
      "account-holder-not-found",
      { attempt, existingAccountHolder },
      ({ attempt, existingAccountHolder }) =>
        attempt.account_holder_not_found && isPresent(existingAccountHolder)
    ).then(() => {
      const replacementInput = transform(
        { input, paymentCustomer, existingAccountHolder },
        (data) => ({
          id: data.existingAccountHolder!.id,
          provider_id: data.input.provider_id,
          context: { customer: data.paymentCustomer },
        })
      )

      const replacement = replacePaymentAccountHolderStep(replacementInput)

      const retryInput = transform(
        { paymentSessionInput, replacement },
        (data) => ({
          ...data.paymentSessionInput,
          context: {
            ...data.paymentSessionInput.context,
            account_holder: data.replacement,
          },
        })
      )

      return createPaymentSessionStep(retryInput).config({
        name: "create-payment-session-with-replacement-account-holder",
      })
    })

    const created = transform(
      { attempt, retried },
      (data) => (data.retried ?? data.attempt.session) as PaymentSessionDTO
    )

    releaseLockStep({
      key: lock.key,
      ownerId: lock.ownerId,
    })

    return new WorkflowResponse(created)
  }
)
