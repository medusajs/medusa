import { currencies as dashboardCurrencies } from "@medusajs/dashboard/lib"
import { currencies } from "../currencies"

jest.mock("@medusajs/ui", () => ({}))

describe("currencies", () => {
  it.each(["MWK", "TJS", "XPF"])(
    "should include the %s currency supported by Medusa",
    (code) => {
      expect(currencies[code]).toEqual(
        expect.objectContaining({ code, symbol_native: expect.any(String) })
      )
    }
  )

  it("should use the current native symbol of the Turkish lira", () => {
    expect(currencies.TRY.symbol_native).toBe("₺")
  })

  it("should match the dashboard's currency list", () => {
    expect(currencies).toEqual(dashboardCurrencies)
  })
})
