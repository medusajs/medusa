import { PaymentModuleOptions } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  PaymentWebhookEvents,
} from "@medusajs/framework/utils"

import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const receivedAt = Date.now()

  try {
    const { provider } = req.params

    const paymentService = req.scope.resolve(Modules.PAYMENT)
    const providerId = provider.startsWith("pp_") ? provider : `pp_${provider}`
    const paymentProviders = await paymentService.listPaymentProviders({
      id: providerId,
      is_enabled: true,
    })

    if (!paymentProviders.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Payment provider ${providerId} is not configured`
      )
    }

    const options: PaymentModuleOptions =
      // @ts-expect-error "Not sure if .options exists on a module"
      paymentService.options || {}

    const event = {
      provider,
      payload: {
        data: req.body,
        rawData: req.rawBody,
        headers: req.headers,
        receivedAt,
      },
    }

    const eventBus = req.scope.resolve(Modules.EVENT_BUS)

    // we delay the processing of the event to avoid a conflict caused by a race condition
    await eventBus.emit(
      {
        name: PaymentWebhookEvents.WebhookReceived,
        data: event,
      },
      {
        delay: options.webhook_delay || 5000,
        attempts: options.webhook_retries || 3,
        // Requests aren't verified yet, so failed ones must not pile up in Redis.
        // BullMQ applies an age or count limit to every failed event, not just this one.
        removeOnFail: true,
      }
    )
  } catch (err) {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Payment webhook error: ${err.message}`)
    res.status(400).json({ message: "Webhook error" })
    return
  }

  res.sendStatus(200)
}
