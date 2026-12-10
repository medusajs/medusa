import {
  IPaymentModuleService,
  Logger,
  PaymentSessionDTO,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  promiseAll,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The data to delete payment sessions.
 */
export interface DeletePaymentSessionStepInput {
  /**
   * The IDs of the payment sessions to delete.
   */
  ids: string[]
}

/**
 * Codes of provider errors that fail the step instead of being logged and skipped, because the session
 * must not be replaced, eg. its payment already succeeded. The error reaches the caller as is, so
 * clients can react to its code.
 */
const TERMINAL_DELETE_ERROR_CODES: string[] = [
  MedusaError.Codes.PAYMENT_SESSION_ALREADY_PAID,
]

const isTerminalDeleteError = (error: unknown): error is MedusaError =>
  MedusaError.isMedusaError(error) &&
  TERMINAL_DELETE_ERROR_CODES.includes(error.code!)

export const deletePaymentSessionsStepId = "delete-payment-sessions"
/**
 * This step deletes one or more payment sessions.
 *
 * Note: This step should not be used alone as it doesn't consider a revert
 * Use {@link deletePaymentSessionsWorkflow} instead, which uses this step.
 */
export const deletePaymentSessionsStep = createStep(
  deletePaymentSessionsStepId,
  async (input: DeletePaymentSessionStepInput, { container }) => {
    const { ids = [] } = input
    const deleted: PaymentSessionDTO[] = []
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const service = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    if (!ids?.length) {
      return new StepResponse([], null)
    }

    const select = [
      "provider_id",
      "currency_code",
      "amount",
      "data",
      "context",
      "payment_collection.id",
    ]

    const sessions = await service.listPaymentSessions({ id: ids }, { select })
    const sessionMap = new Map(sessions.map((s) => [s.id, s]))

    const promises: Promise<void>[] = []
    let terminalError: MedusaError | undefined

    for (const id of ids) {
      const session = sessionMap.get(id)!

      // As this requires an external method call, we will try to delete as many successful calls
      // as possible and pass them over to the compensation step to be recreated if any of the
      // payment sessions fails to delete.
      const promise = service
        .deletePaymentSession(id)
        .then((res) => {
          deleted.push(session)
        })
        .catch((e) => {
          if (isTerminalDeleteError(e)) {
            terminalError ??= e
            return
          }

          logger.error(
            `Encountered an error when trying to delete payment session - ${id} - ${e}`
          )
        })

      promises.push(promise)
    }

    await promiseAll(promises)

    if (terminalError) {
      throw terminalError
    }

    return new StepResponse(
      deleted.map((d) => d.id),
      deleted
    )
  },
  async (deletedPaymentSessions, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const service = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    if (!deletedPaymentSessions?.length) {
      return
    }

    for (const paymentSession of deletedPaymentSessions) {
      if (!paymentSession.payment_collection?.id) {
        continue
      }

      // The new session is created with empty provider data. The deleted
      // session's data describes the old payment (e.g. a spent Stripe
      // PaymentIntent, retrieved with an expanded payment method), and
      // reusing it makes the provider reject the new session. Provider
      // context is carried over separately through `context`.
      const payload = {
        provider_id: paymentSession.provider_id,
        currency_code: paymentSession.currency_code,
        amount: paymentSession.amount,
        data: {},
        context: paymentSession.context,
      }

      // Creating a payment session also requires an external call. If we fail to recreate the
      // payment step, we would have to compensate successfully even though it didn't recreate
      // all the necessary sessions. We accept a level of risk here for the payment collection to
      // be set in an incomplete state.
      try {
        await service.createPaymentSession(
          paymentSession.payment_collection?.id,
          payload
        )
      } catch (e) {
        logger.error(
          `Encountered an error when trying to recreate payment session ${
            paymentSession.id
          } for payment collection ${
            paymentSession.payment_collection?.id
          } - ${e instanceof Error ? e.message : JSON.stringify(e)}`
        )
      }
    }
  }
)
