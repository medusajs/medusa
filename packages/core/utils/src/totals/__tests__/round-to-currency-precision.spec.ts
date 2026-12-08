import { roundToCurrencyPrecision } from "../round-to-currency-precision"

describe("roundToCurrencyPrecision", () => {
  const OriginalNumberFormat = Intl.NumberFormat

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe.each(["en-US", "de-DE", "ja-JP", "ar-EG"])("under %s", (locale) => {
    beforeEach(() => {
      jest
        .spyOn(Intl, "NumberFormat")
        .mockImplementation(
          (_locales, options) => new OriginalNumberFormat(locale, options)
        )
    })

    it.each([
      ["usd", 200.129, "200.13"],
      ["eur", 200.129, "200.13"],
      ["eur", 35.4745, "35.47"],
      ["eur", 4.4955, "4.50"],
      ["jpy", 1999.6, "2000"],
      ["kwd", 1.23456, "1.235"],
      ["eur", -4.4955, "-4.50"],
      ["eur", 35.47, "35.47"],
    ])("should round %s %s to its currency precision", (currency, amount, expected) => {
      expect(roundToCurrencyPrecision(amount, currency)).toBe(expected)
    })
  })

  it("should keep the full precision for a malformed currency code", () => {
    expect(roundToCurrencyPrecision(200.12345, "xx")).toBe(200.12345)
  })

  it("should return the amount untouched without a currency code", () => {
    expect(roundToCurrencyPrecision(200.12345, null)).toBe(200.12345)
    expect(roundToCurrencyPrecision(200.12345, undefined)).toBe(200.12345)
  })

  it("should keep a big amount exact", () => {
    expect(roundToCurrencyPrecision("9007199254740993.129", "usd")).toBe(
      "9007199254740993.13"
    )
  })
})
