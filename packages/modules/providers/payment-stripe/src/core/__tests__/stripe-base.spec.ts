import type { ProviderWebhookPayload } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type { StripeOptions } from "../../types"

import IdealProviderService from "../../services/stripe-ideal"
import StripeProviderService from "../../services/stripe-provider"

const defaultOptions: StripeOptions = {
  apiKey: "sk_test_123",
  webhookSecret: "whsec_test_123",
}

describe("StripeBase", () => {
  describe("constructor", () => {
    it("uses the 2024-04-10 API version by default", () => {
      const service = new StripeProviderService({}, defaultOptions)

      expect(service["stripe_"].getApiField("version")).toBe("2024-04-10")
    })

    it("uses the apiVersion option when provided", () => {
      const service = new StripeProviderService(
        {},
        { ...defaultOptions, apiVersion: "2026-10-28.endive" }
      )

      expect(service["stripe_"].getApiField("version")).toBe(
        "2026-10-28.endive"
      )
    })
  })

  describe("normalizePaymentIntentParameters", () => {
    it("prefers extra.payment_method_configuration over options.paymentMethodConfiguration", () => {
      const service = new StripeProviderService(
        {},
        { ...defaultOptions, paymentMethodConfiguration: "pmc_option" }
      )

      const params = service.normalizePaymentIntentParameters({
        payment_method_configuration: "pmc_extra",
      })

      expect(params.payment_method_configuration).toBe("pmc_extra")
    })

    it("uses options.paymentMethodConfiguration when extra is not set", () => {
      const service = new StripeProviderService(
        {},
        { ...defaultOptions, paymentMethodConfiguration: "pmc_option" }
      )

      const params = service.normalizePaymentIntentParameters()

      expect(params.payment_method_configuration).toBe("pmc_option")
    })

    it("does not set payment_method_configuration for specialized providers with fixed payment_method_types", () => {
      const service = new IdealProviderService(
        {},
        {
          ...defaultOptions,
          paymentMethodConfiguration: "pmc_option",
        }
      )

      const params = service.normalizePaymentIntentParameters()

      expect(params.payment_method_types).toEqual(["ideal"])
      expect(params.payment_method_configuration).toBeUndefined()
    })

    it("does not set payment_method_configuration when extra.payment_method_types is provided", () => {
      const service = new StripeProviderService(
        {},
        {
          ...defaultOptions,
          paymentMethodConfiguration: "pmc_option",
        }
      )

      const params = service.normalizePaymentIntentParameters({
        payment_method_types: ["card"],
        payment_method_configuration: "pmc_extra",
      })

      expect(params.payment_method_types).toEqual(["card"])
      expect(params.payment_method_configuration).toBeUndefined()
    })

    it("sends payment_method_types on API versions before 2026-07-29", () => {
      const service = new IdealProviderService(
        {},
        { ...defaultOptions, apiVersion: "2026-06-24.dahlia" }
      )

      const params = service.normalizePaymentIntentParameters()

      expect(params.payment_method_types).toEqual(["ideal"])
      expect(params.allowed_payment_method_types).toBeUndefined()
    })

    it.each(["2026-07-29.dahlia", "2026-10-28.endive"])(
      "sends allowed_payment_method_types on API version %s",
      (apiVersion) => {
        const service = new StripeProviderService(
          {},
          { ...defaultOptions, apiVersion }
        )

        const params = service.normalizePaymentIntentParameters({
          payment_method_types: ["card"],
        })

        expect(params.allowed_payment_method_types).toEqual(["card"])
        expect(params.payment_method_types).toBeUndefined()
      }
    )

    it("keeps existing defaults when payment method configuration is not provided", () => {
      const service = new StripeProviderService({}, defaultOptions)

      const params = service.normalizePaymentIntentParameters()

      expect(params.payment_method_configuration).toBeUndefined()
      expect(params.capture_method).toBe("manual")
    })
  })

  describe("constructWebhookEvent", () => {
    it("wraps signature verification failures with a normalized error", () => {
      const service = new StripeProviderService({}, defaultOptions)

      expect(() =>
        service.constructWebhookEvent({
          data: {},
          rawData: "{}",
          headers: { "stripe-signature": "invalid-signature" },
        } as ProviderWebhookPayload["payload"])
      ).toThrow("An error occurred in constructWebhookEvent")
    })
  })

  describe("deletePayment", () => {
    const stripeError = (status: string) =>
      Object.assign(new Error("Unexpected state"), {
        payment_intent: { id: "pi_123", status },
      })

    const mockSucceeded = (
      service: StripeProviderService,
      charge: Record<string, unknown> | null
    ) => {
      jest
        .spyOn(service["stripe_"].paymentIntents, "cancel")
        .mockRejectedValue(stripeError("succeeded"))
      return jest
        .spyOn(service["stripe_"].paymentIntents, "retrieve")
        .mockResolvedValue({
          id: "pi_123",
          status: "succeeded",
          latest_charge: charge,
        } as any)
    }

    it("doesn't throw when the succeeded payment intent was fully refunded", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      const retrieve = mockSucceeded(service, { id: "ch_1", refunded: true })

      const result = await service.deletePayment({ data: { id: "pi_123" } })

      expect(retrieve).toHaveBeenCalledWith("pi_123", {
        expand: ["latest_charge"],
      })
      expect(result.data).toEqual(
        expect.objectContaining({ id: "pi_123", status: "succeeded" })
      )
    })

    it("throws when the succeeded payment intent wasn't refunded, so a paid session isn't deleted", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      mockSucceeded(service, { id: "ch_1", refunded: false })

      await expect(
        service.deletePayment({ data: { id: "pi_123" } })
      ).rejects.toMatchObject({
        type: MedusaError.Types.NOT_ALLOWED,
        code: MedusaError.Codes.PAYMENT_SESSION_ALREADY_PAID,
        message: expect.stringContaining("An error occurred in deletePayment"),
      })
    })

    it("still throws other cancelation errors", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].paymentIntents, "cancel")
        .mockRejectedValue(stripeError("processing"))

      await expect(
        service.deletePayment({ data: { id: "pi_123" } })
      ).rejects.toThrow("An error occurred in cancelPayment")
    })
  })

  describe("initiatePayment", () => {
    const stripeError = (param: string) =>
      Object.assign(new Error(`No such ${param}`), {
        type: "StripeInvalidRequestError",
        code: "resource_missing",
        param,
      })

    const initiate = (service: StripeProviderService) =>
      service.initiatePayment({
        amount: 100,
        currency_code: "usd",
        context: { account_holder: { data: { id: "cus_123" } } },
      } as any)

    it("reports a customer that doesn't exist in the Stripe account", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].paymentIntents, "create")
        .mockRejectedValue(stripeError("customer"))

      await expect(initiate(service)).rejects.toMatchObject({
        type: MedusaError.Types.NOT_FOUND,
        code: MedusaError.Codes.ACCOUNT_HOLDER_NOT_FOUND,
      })
    })

    it("doesn't report other missing resources as a missing customer", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].paymentIntents, "create")
        .mockRejectedValue(stripeError("payment_method"))

      await expect(initiate(service)).rejects.toThrow(
        "An error occurred in InitiatePayment"
      )
    })
  })

  describe("deleteAccountHolder", () => {
    const context = { account_holder: { data: { id: "cus_123" } } }

    it("doesn't throw when the customer is already gone", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest.spyOn(service["stripe_"].customers, "del").mockRejectedValue(
        Object.assign(new Error("No such customer: 'cus_123'"), {
          code: "resource_missing",
        })
      )

      expect(await service.deleteAccountHolder({ context } as any)).toEqual({})
    })

    it("still throws other errors", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].customers, "del")
        .mockRejectedValue(new Error("Stripe is down"))

      await expect(
        service.deleteAccountHolder({ context } as any)
      ).rejects.toThrow("An error occurred in deleteAccountHolder")
    })
  })

  describe("authorizePayment", () => {
    const intent = { id: "pi_123", status: "requires_capture" }

    it("uses the payment intent id from the session data", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      const retrieve = jest
        .spyOn(service["stripe_"].paymentIntents, "retrieve")
        .mockResolvedValue(intent as any)
      const search = jest.spyOn(service["stripe_"].paymentIntents, "search")

      const result = await service.authorizePayment({
        data: { id: "pi_123" },
        context: { session_id: "payses_123" },
      })

      expect(search).not.toHaveBeenCalled()
      expect(retrieve).toHaveBeenCalledWith("pi_123", {
        expand: ["payment_method"],
      })
      expect(result).toEqual({ status: "authorized", data: intent })
    })

    it("finds the payment intent by session id when the session data has no intent id", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      const search = jest
        .spyOn(service["stripe_"].paymentIntents, "search")
        .mockResolvedValue({ data: [intent] } as any)
      const retrieve = jest
        .spyOn(service["stripe_"].paymentIntents, "retrieve")
        .mockResolvedValue(intent as any)

      const result = await service.authorizePayment({
        data: {},
        context: { session_id: "payses_123" },
      })

      expect(search).toHaveBeenCalledWith({
        query: "metadata['session_id']:'payses_123'",
        limit: 1,
      })
      expect(retrieve).toHaveBeenCalledWith("pi_123", {
        expand: ["payment_method"],
      })
      expect(result).toEqual({ status: "authorized", data: intent })
    })

    it("throws when no payment intent has the session id yet", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].paymentIntents, "search")
        .mockResolvedValue({ data: [] } as any)

      await expect(
        service.authorizePayment({
          data: {},
          context: { session_id: "payses_123" },
        })
      ).rejects.toThrow("No payment intent ID provided")
    })
  })

  describe("cancelPayment", () => {
    it("throws when the payment intent already succeeded", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      jest
        .spyOn(service["stripe_"].paymentIntents, "cancel")
        .mockRejectedValue(
          Object.assign(new Error("Unexpected state"), {
            payment_intent: { id: "pi_123", status: "succeeded" },
          })
        )

      await expect(
        service.cancelPayment({ data: { id: "pi_123" } })
      ).rejects.toThrow("An error occurred in cancelPayment")
    })
  })

  describe("buildError", () => {
    const refund = (service: StripeProviderService) =>
      service.refundPayment({
        amount: 20.01,
        data: { id: "pi_123", currency: "eur" },
      } as any)

    const rejectRefund = (
      service: StripeProviderService,
      error: Record<string, unknown>
    ) =>
      jest
        .spyOn(service["stripe_"].refunds, "create")
        .mockRejectedValue(Object.assign(new Error(String(error.message)), error))

    it("reports a refund Stripe refuses as invalid data with Stripe's message", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      rejectRefund(service, {
        message:
          "Refund amount (€20.01) is greater than charge amount (€20.00)",
        type: "StripeInvalidRequestError",
        code: "amount_too_large",
      })

      await expect(refund(service)).rejects.toMatchObject({
        type: MedusaError.Types.INVALID_DATA,
        code: "amount_too_large",
        message: expect.stringContaining(
          "Refund amount (€20.01) is greater than charge amount (€20.00)"
        ),
      })
    })

    it("reports a declined card as a payment authorization error", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      rejectRefund(service, {
        message: "Your card was declined.",
        type: "StripeCardError",
        code: "card_declined",
      })

      await expect(refund(service)).rejects.toMatchObject({
        type: MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR,
        code: "card_declined",
      })
    })

    it("reports a rejected API key as unauthorized", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      rejectRefund(service, {
        message: "Invalid API Key provided",
        type: "StripeAuthenticationError",
        code: "api_key_invalid",
      })

      await expect(refund(service)).rejects.toMatchObject({
        type: MedusaError.Types.UNAUTHORIZED,
        code: "api_key_invalid",
      })
    })

    it("leaves errors that say nothing about the request untyped", async () => {
      const service = new StripeProviderService({}, defaultOptions)
      rejectRefund(service, {
        message: "Stripe is down",
        type: "StripeAPIError",
      })

      const error = await refund(service).catch((e) => e)

      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(MedusaError)
      expect(error.message).toContain("An error occurred in refundPayment")
    })
  })
})
