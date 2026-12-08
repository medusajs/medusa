import { BigNumberInput } from "@medusajs/types"
import { MathBN } from "./math"

/**
 * Rounds an amount to the precision of the given currency, so that an amount
 * flowing into a payment provider is expressed in whole minor units.
 *
 * The precision is resolved the same way the payment module resolves it for its
 * capture and refund comparisons, and an unknown currency keeps the amount's
 * full precision. The result is returned as a string so it survives the
 * serialization that happens between workflow steps.
 */
export function roundToCurrencyPrecision(
  amount: BigNumberInput,
  currencyCode?: string | null
): BigNumberInput {
  if (amount == null || !currencyCode) {
    return amount
  }

  let precision: number | undefined = undefined
  try {
    precision = Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currencyCode,
    }).resolvedOptions().maximumFractionDigits
  } catch {
    // Unknown currency, keep the full precision
  }

  if (precision === undefined) {
    return amount
  }

  return MathBN.convert(amount, precision).toFixed(precision)
}
