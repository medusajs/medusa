import { calculateCreditLinesTotal } from "../index"

describe("calculateCreditLinesTotal", function () {
  it("keeps a net negative credit line total", function () {
    const result = calculateCreditLinesTotal({
      creditLines: [{ amount: 100 }, { amount: -206 }],
      currencyCode: "usd",
    })

    expect(Number(result.creditLinesTotal)).toEqual(-106)
    expect(Number(result.creditLinesSubtotal)).toEqual(-106)
  })

  it("keeps a net positive credit line total", function () {
    const result = calculateCreditLinesTotal({
      creditLines: [{ amount: 40 }],
      currencyCode: "usd",
    })

    expect(Number(result.creditLinesTotal)).toEqual(40)
    expect(Number(result.creditLinesSubtotal)).toEqual(40)
  })

  it("keeps a credit line of exactly one currency unit", function () {
    const result = calculateCreditLinesTotal({
      creditLines: [{ amount: 0.01 }],
      currencyCode: "eur",
    })

    expect(Number(result.creditLinesTotal)).toEqual(0.01)
    expect(Number(result.creditLinesSubtotal)).toEqual(0.01)
  })

  it("keeps a credit line smaller than one currency unit on either sign", function () {
    const positive = calculateCreditLinesTotal({
      creditLines: [{ amount: 0.0058 }],
      currencyCode: "eur",
    })
    const negative = calculateCreditLinesTotal({
      creditLines: [{ amount: -0.0058 }],
      currencyCode: "eur",
    })

    expect(Number(positive.creditLinesTotal)).toEqual(0.0058)
    expect(Number(positive.creditLinesSubtotal)).toEqual(0.0058)
    expect(Number(negative.creditLinesTotal)).toEqual(-0.0058)
    expect(Number(negative.creditLinesSubtotal)).toEqual(-0.0058)
  })

  it("rounds a floating point residue to zero on either sign", function () {
    const positive = calculateCreditLinesTotal({
      creditLines: [{ amount: 0.00001 }],
      currencyCode: "usd",
    })
    const negative = calculateCreditLinesTotal({
      creditLines: [{ amount: -0.00001 }],
      currencyCode: "usd",
    })

    expect(Number(positive.creditLinesTotal)).toEqual(0)
    expect(Number(positive.creditLinesSubtotal)).toEqual(0)
    expect(Number(negative.creditLinesTotal)).toEqual(0)
    expect(Number(negative.creditLinesSubtotal)).toEqual(0)
  })
})
