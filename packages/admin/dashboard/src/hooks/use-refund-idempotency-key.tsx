import { useCallback, useRef } from "react"

// `crypto.randomUUID` is undefined when the admin is served over plain HTTP.
const generateKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")

/**
 * Hook to get an idempotency key for a refund. The same payment and amount
 * return the same key until the component unmounts, so resubmitting a refund
 * whose response was lost doesn't refund twice.
 */
export const useRefundIdempotencyKey = () => {
  const keys = useRef(new Map<string, string>())

  return useCallback((paymentId: string, amount: number) => {
    const refund = `${paymentId}:${amount}`
    const key = keys.current.get(refund) ?? generateKey()
    keys.current.set(refund, key)

    return key
  }, [])
}
