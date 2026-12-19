import {
  backoffDelayMs,
  MAX_BACKOFF_MS,
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../delivery-options"

describe("resolveDeliveryOptions", () => {
  it("defaults to one attempt without backoff, as the Redis provider", () => {
    expect(resolveDeliveryOptions()).toEqual({ maxAttempts: 1, backoff: null })
  })

  it("lets message options win over emit options, and those over module options", () => {
    expect(
      resolveDeliveryOptions(
        { attempts: 2, backoff: 100 },
        { attempts: 3 },
        { backoff: { type: "exponential", delay: 10 } }
      )
    ).toEqual({
      maxAttempts: 3,
      backoff: { type: "exponential", delay: 10 },
    })
  })

  it("doesn't let an undefined option override a lower layer", () => {
    expect(
      resolveDeliveryOptions(
        { attempts: 3, backoff: 100 },
        { attempts: undefined },
        { backoff: undefined }
      )
    ).toEqual({ maxAttempts: 3, backoff: 100 })
  })

  it("ignores invalid attempts and backoffs", () => {
    expect(
      resolveDeliveryOptions({
        attempts: 0,
        backoff: { type: "jitter" } as any,
      })
    ).toEqual({ maxAttempts: 1, backoff: null })
    expect(resolveDeliveryOptions({ attempts: 2.5 }).maxAttempts).toBe(1)
  })
})

describe("backoffDelayMs", () => {
  it("retries at once without a backoff", () => {
    expect(backoffDelayMs(null, 3)).toBe(0)
  })

  it("waits a fixed delay given as a number or as a fixed backoff", () => {
    expect(backoffDelayMs(250, 0)).toBe(250)
    expect(backoffDelayMs(250, 4)).toBe(250)
    expect(backoffDelayMs({ type: "fixed", delay: 100 }, 4)).toBe(100)
  })

  it("doubles an exponential backoff per failed attempt, starting at the delay", () => {
    const backoff = { type: "exponential" as const, delay: 100 }
    expect(
      [0, 1, 2, 3].map((failed) => backoffDelayMs(backoff, failed))
    ).toEqual([100, 200, 400, 800])
  })

  it("waits at most a day", () => {
    expect(backoffDelayMs({ type: "exponential", delay: 1_000 }, 40)).toBe(
      MAX_BACKOFF_MS
    )
    expect(backoffDelayMs(MAX_BACKOFF_MS * 2, 0)).toBe(MAX_BACKOFF_MS)
  })
})

describe("unsupportedOptions", () => {
  it("names the options this provider doesn't read", () => {
    expect(
      unsupportedOptions({
        attempts: 2,
        backoff: 1,
        internal: true,
        groupedEventsTTL: 10,
        delay: 1000,
        priority: 1,
        jobId: undefined,
      })
    ).toEqual(["delay", "priority"])
  })
})
