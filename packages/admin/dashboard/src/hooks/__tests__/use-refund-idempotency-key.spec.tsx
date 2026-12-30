// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useRefundIdempotencyKey } from "../use-refund-idempotency-key"

describe("useRefundIdempotencyKey", () => {
  it("reuses the key when the same refund is retried", () => {
    const { result, rerender } = renderHook(() => useRefundIdempotencyKey())

    const key = result.current("pay_1", 10)
    rerender()

    expect(key).toMatch(/^[0-9a-f]{32}$/)
    expect(result.current("pay_1", 10)).toBe(key)
  })

  it("uses a different key per payment and amount", () => {
    const { result } = renderHook(() => useRefundIdempotencyKey())

    const key = result.current("pay_1", 10)

    expect(result.current("pay_1", 20)).not.toBe(key)
    expect(result.current("pay_2", 10)).not.toBe(key)
    expect(result.current("pay_1", 10)).toBe(key)
  })

  it("uses a different key when the form is reopened", () => {
    const first = renderHook(() => useRefundIdempotencyKey())
    const key = first.result.current("pay_1", 10)
    first.unmount()

    const second = renderHook(() => useRefundIdempotencyKey())

    expect(second.result.current("pay_1", 10)).not.toBe(key)
  })
})
