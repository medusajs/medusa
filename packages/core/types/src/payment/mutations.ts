import { BigNumberInput } from "../totals"
import {
  FilterablePaymentCollectionProps,
  PaymentCollectionStatus,
  PaymentSessionStatus,
} from "./common"
import {
  PaymentAccountHolderDTO,
  PaymentCustomerDTO,
  PaymentProviderContext,
} from "./provider"

/**
 * The payment collection to be created.
 */
export interface CreatePaymentCollectionDTO {
  /**
   * The ISO 3 character currency code of the payment collection.
   */
  currency_code: string

  /**
   * The amount of the payment collection.
   */
  amount: BigNumberInput

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The attributes to update in the payment collection.
 */
export interface UpdatePaymentCollectionDTO
  extends Partial<CreatePaymentCollectionDTO> {
  /**
   * The ID of the payment collection.
   */
  id: string
}

/**
 * The attributes in the payment collection to be created or updated.
 */
export interface UpsertPaymentCollectionDTO {
  /**
   * The ID of the payment collection.
   */
  id?: string

  /**
   * The ISO 3 character currency code of the payment collection.
   */
  currency_code?: string

  /**
   * The amount of the payment collection.
   */
  amount?: BigNumberInput

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The attributes to update in the payment collection.
 */
export interface PaymentCollectionUpdatableFields {
  /**
   * The ISO 3 character currency code of the payment collection.
   */
  currency_code?: string

  /**
   * The status of the payment collection
   */
  status?: PaymentCollectionStatus

  /**
   * The amount of the payment collection.
   */
  amount?: BigNumberInput

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The payment to be created.
 */
export interface CreatePaymentDTO {
  /**
   * The amount of the payment.
   */
  amount: BigNumberInput

  /**
   * The ISO 3 character currency code of the payment.
   */
  currency_code: string

  /**
   * The associated provider's ID.
   */
  provider_id: string

  /**
   * The data necessary for the associated payment provider to process the payment.
   */
  data: Record<string, unknown>

  /**
   * The ID of the payment session this payment was created from.
   */
  payment_session_id: string

  /**
   * The associated payment collection's ID.
   */
  payment_collection_id: string
}

/**
 * The attributes to update in the payment.
 */
export interface UpdatePaymentDTO {
  /**
   * The ID of the payment.
   */
  id: string
}

/**
 * The capture to be created.
 */
export interface CreateCaptureDTO {
  /**
   * The amount of the capture.
   */
  amount?: BigNumberInput

  /**
   * The associated payment's ID.
   */
  payment_id: string

  /**
   * Who captured the payment. For example,
   * a user's ID.
   */
  captured_by?: string

  /**
   * Whether the capture was automatically captured.
   */
  is_captured?: boolean
}

/**
 * The refund to be created.
 */
export interface CreateRefundDTO {
  /**
   * The amount of the refund.
   */
  amount?: BigNumberInput

  /**
   * The associated payment's ID.
   */
  payment_id: string

  /**
   * The associated refund reason's ID.
   */
  refund_reason_id?: string | null

  /**
   * A text field that adds some information about the refund
   */
  note?: string

  /**
   * Who refunded the payment. For example,
   * a user's ID.
   */
  created_by?: string

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>

  /**
   * A caller-supplied key that makes the refund idempotent at the payment
   * provider. Retrying a refund with the same key never moves funds twice,
   * even when the response of the original request was lost.
   *
   * When omitted, every request starts a new refund, so a retry after a lost
   * response can refund twice.
   */
  idempotency_key?: string
}

/**
 * The payment session to be created.
 */
export interface CreatePaymentSessionDTO {
  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * The ISO 3 character currency code of the payment session.
   */
  currency_code: string

  /**
   * The amount to be authorized.
   */
  amount: BigNumberInput

  /**
   * Necessary data for the associated payment provider to process the payment.
   */
  data: Record<string, unknown>

  /**
   * Necessary context data for the associated payment provider.
   */
  context?: PaymentProviderContext

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The attributes to update in a payment session.
 */
export interface UpdatePaymentSessionDTO {
  /**
   * The payment session's ID.
   */
  id: string

  /**
   * Necessary data for the associated payment provider to process the payment.
   */
  data: Record<string, unknown>

  /**
   * The ISO 3 character currency code.
   */
  currency_code: string

  /**
   * The amount to be authorized.
   */
  amount: BigNumberInput

  /**
   * The status of the payment session.
   */
  status?: PaymentSessionStatus

  /**
   * Necessary context data for the associated payment provider.
   */
  context?: PaymentProviderContext

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The payment provider to be created.
 */
export interface CreatePaymentProviderDTO {
  /**
   * The provider's ID.
   */
  id: string

  /**
   * Whether the provider is enabled.
   */
  is_enabled?: boolean
}

/**
 * The payment session to be created.
 */
export interface CreateAccountHolderDTO {
  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * Necessary context data for the associated payment provider.
   */
  context: PaymentProviderContext & {
    /**
     * The customer information from Medusa.
     */
    customer: PaymentCustomerDTO
  }
}

export interface UpdateAccountHolderDTO {
  /**
   * The ID of the account holder.
   */
  id: string

  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * Necessary context data for the associated payment provider.
   */
  context: PaymentProviderContext & {
    /**
     * The account holder information from Medusa.
     */
    account_holder: PaymentAccountHolderDTO
  }

  /**
   * Holds custom data in key-value pairs.
   */
  metadata?: Record<string, unknown>
}

/**
 * The details of the account holder to replace.
 */
export interface ReplaceAccountHolderDTO {
  /**
   * The ID of the account holder.
   */
  id: string

  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * Necessary context data for the associated payment provider.
   */
  context: PaymentProviderContext & {
    /**
     * The customer information from Medusa.
     */
    customer: PaymentCustomerDTO
  }
}

/**
 * The details of the webhook event payload.
 */
export interface ProviderWebhookPayload {
  /**
   * The ID of the provider to pass the webhook event payload to.
   */
  provider: string

  /**
   * The webhook event payload passed to the specified provider.
   */
  payload: {
    /**
     * The parsed webhook body.
     */
    data: Record<string, unknown>

    /**
     * The raw webhook request body.
     */
    rawData: string | Buffer

    /**
     * The headers of the webhook request.
     */
    headers: Record<string, unknown>

    /**
     * When the webhook request was received, as a Unix timestamp in milliseconds.
     * Providers can use it to check a signature's timestamp against the time the
     * request arrived, rather than the time the queued event is processed.
     */
    receivedAt?: number
  }
}

export interface CreateRefundReasonDTO {
  /**
   * The label of the refund reason
   */
  label: string
  /**
   * The code of the refund reason
   */
  code: string
  /**
   * The description of the refund reason
   */
  description?: string | null
  /**
   * The metadata of the refund reason
   */
  metadata?: Record<string, unknown> | null
}

export interface UpdateRefundReasonDTO {
  /**
   * The id of the refund reason
   */
  id: string
  /**
   * The label of the refund reason
   */
  label?: string
  /**
   * The description of the refund reason
   */
  description?: string | null
  /**
   * The metadata of the refund reason
   */
  metadata?: Record<string, unknown> | null
}

/**
 * The payment method to be created.
 */
export interface CreatePaymentMethodDTO {
  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * Necessary data for the associated payment provider to process the payment.
   */
  data: Record<string, unknown>

  /**
   * Necessary context data for the associated payment provider.
   */
  context: PaymentProviderContext
}

/**
 * The payment method to be deleted.
 * 
 * @since 2.16.0
 */
export interface DeletePaymentMethodDTO {
  /**
   * The ID of the payment method in the payment provider.
   */
  id: string

  /**
   * The provider's ID.
   */
  provider_id: string

  /**
   * Data for the associated payment provider to delete the payment method.
   */
  data?: Record<string, unknown>

  /**
   * Necessary context data for the associated payment provider.
   */
  context?: PaymentProviderContext
}

/**
 * The attributes to update in the payment collection with the specified ID.
 *
 * @since 2.25.8
 */
export interface UpdatePaymentCollectionWithIdDTO extends PaymentCollectionUpdatableFields {
  /**
   * The ID of the payment collection to update.
   *
   * @since 2.25.8
   */
  id: string
}

/**
 * The attributes to update in the payment collections matching the specified filters.
 *
 * @since 2.25.8
 */
export interface UpdatePaymentCollectionWithSelectorDTO {
  /**
   * The filters specifying which payment collections to update.
   *
   * @since 2.25.8
   */
  selector: FilterablePaymentCollectionProps

  /**
   * The attributes to update in the payment collections.
   *
   * @since 2.25.8
   */
  data: PaymentCollectionUpdatableFields
}
