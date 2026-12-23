import { MedusaError } from "@medusajs/framework/utils"
import PaymentModuleService from "../payment-module"

const callGetWebhookActionAndData = (eventData: any, paymentProviderService: any) =>
  (PaymentModuleService.prototype as any).getWebhookActionAndData.call(
    { paymentProviderService_: paymentProviderService },
    eventData,
    { manager: { __fake: true } }
  )

describe("getWebhookActionAndData", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a number", 123],
    ["an object", { foo: "bar" }],
  ])("should throw a MedusaError instead of a TypeError when provider is %s", async (_label, provider) => {
    const paymentProviderService = {
      getWebhookActionAndData: jest.fn(),
    }

    let error: any
    try {
      await callGetWebhookActionAndData(
        { provider, payload: { data: {}, rawData: "", headers: {} } },
        paymentProviderService
      )
    } catch (e) {
      error = e
    }

    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(paymentProviderService.getWebhookActionAndData).not.toHaveBeenCalled()
  })

  it("should still resolve the provider id and delegate for a valid string provider", async () => {
    const paymentProviderService = {
      getWebhookActionAndData: jest.fn().mockResolvedValue({ action: "authorized" }),
    }

    const payload = { data: {}, rawData: "", headers: {} }
    const result = await callGetWebhookActionAndData(
      { provider: "stripe", payload },
      paymentProviderService
    )

    expect(paymentProviderService.getWebhookActionAndData).toHaveBeenCalledWith(
      "pp_stripe",
      payload
    )
    expect(result).toEqual({ action: "authorized" })
  })
})
