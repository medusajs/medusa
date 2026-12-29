import { EventPriority } from "@medusajs/framework/utils"
import {
  backoffDelayMs,
  MAX_BACKOFF_MS,
  MAX_DELAY_MS,
  resolveDeliveryOptions,
  unsupportedOptions,
} from "../delivery-options"

describe("resolveDeliveryOptions", () => {
  it("defaults to one attempt without backoff, as the Redis provider", () => {
    expect(resolveDeliveryOptions()).toEqual({
      maxAttempts: 1,
      backoff: null,
      priority: EventPriority.DEFAULT,
      delayMs: 0,
      dedupId: null,
      orderingKey: null,
      deleteOnDelivery: false,
      invalid: [],
      clamped: [],
    })
  })

  it("lowers a delay above the maximum to it", () => {
    expect(resolveDeliveryOptions({ delay: 1e20 })).toMatchObject({
      delayMs: MAX_DELAY_MS,
      clamped: ["delay"],
      invalid: [],
    })
  })

  it("lets a message be kept when its emit opts out, and the other way around", () => {
    expect(
      resolveDeliveryOptions(
        { deleteOnDelivery: true },
        { deleteOnDelivery: false }
      )
    ).toMatchObject({ deleteOnDelivery: false })
    expect(
      resolveDeliveryOptions({}, { deleteOnDelivery: true })
    ).toMatchObject({
      deleteOnDelivery: true,
    })
    expect(unsupportedOptions({ deleteOnDelivery: true })).toEqual([])
  })

  it("lets message options win over emit options, and those over module options", () => {
    expect(
      resolveDeliveryOptions(
        { attempts: 2, backoff: 100 },
        { attempts: 3 },
        { backoff: { type: "exponential", delay: 10 } }
      )
    ).toMatchObject({
      maxAttempts: 3,
      backoff: { type: "exponential", delay: 10 },
    })
  })

  it("doesn't let an undefined option override a lower layer", () => {
    expect(
      resolveDeliveryOptions(
        { attempts: 3, backoff: 100, priority: 5, delay: 10 },
        { attempts: undefined, priority: undefined },
        { backoff: undefined, delay: undefined }
      )
    ).toEqual(
      expect.objectContaining({
        maxAttempts: 3,
        backoff: 100,
        priority: 5,
        delayMs: 10,
        invalid: [],
      })
    )
  })

  it("ignores invalid attempts and backoffs", () => {
    expect(
      resolveDeliveryOptions({
        attempts: 0,
        backoff: { type: "jitter" } as any,
      })
    ).toMatchObject({ maxAttempts: 1, backoff: null })
    expect(resolveDeliveryOptions({ attempts: 2.5 }).maxAttempts).toBe(1)
  })

  it("resolves priority and delay with the same precedence", () => {
    expect(
      resolveDeliveryOptions(
        { priority: 50, delay: 100 },
        { priority: 10 },
        { delay: 250 }
      )
    ).toMatchObject({ priority: 10, delayMs: 250, invalid: [] })
  })

  it("gives internal events the lowest priority, unless one is set", () => {
    expect(resolveDeliveryOptions({ internal: true }).priority).toBe(
      EventPriority.LOWEST
    )
    expect(
      resolveDeliveryOptions({ internal: true }, { priority: 10 }).priority
    ).toBe(10)
  })

  it("falls back to the defaults for an invalid priority or delay, as the Redis provider", () => {
    expect(
      resolveDeliveryOptions({ internal: true, priority: 0, delay: -1 })
    ).toMatchObject({
      priority: EventPriority.DEFAULT,
      delayMs: 0,
      invalid: ["priority", "delay"],
    })
    expect(
      resolveDeliveryOptions({ priority: EventPriority.LOWEST + 1 }).invalid
    ).toEqual(["priority"])
  })

  it("keeps job ids and deduplication ids apart, and prefers the job id", () => {
    expect(resolveDeliveryOptions({ jobId: "a" }).dedupId).toBe("job:a")
    expect(resolveDeliveryOptions({ deduplication: { id: "a" } }).dedupId).toBe(
      "dedup:a"
    )
    expect(resolveDeliveryOptions({ debounce: { id: "a" } }).dedupId).toBe(
      "dedup:a"
    )
    expect(
      resolveDeliveryOptions({ jobId: "a", deduplication: { id: "b" } }).dedupId
    ).toBe("job:a")
    expect(resolveDeliveryOptions({ jobId: "" }).dedupId).toBeNull()
  })

  it("reads the ordering key with the same precedence", () => {
    expect(resolveDeliveryOptions(undefined, {}).orderingKey).toBeNull()
    expect(
      resolveDeliveryOptions(
        undefined,
        { orderingKey: "emit" },
        { orderingKey: "message" }
      ).orderingKey
    ).toEqual("message")
  })

  it("reads a null ordering key as none, over a lower layer's key", () => {
    const options = resolveDeliveryOptions(
      undefined,
      { orderingKey: "emit" },
      { orderingKey: null }
    )
    expect(options.orderingKey).toBeNull()
    expect(options.invalid).toEqual([])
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
  it("accepts removeOnFail, which core sets for the Redis provider", () => {
    expect(unsupportedOptions({ removeOnFail: true })).toEqual([])
  })

  it("names the options this provider doesn't read", () => {
    expect(
      unsupportedOptions({
        attempts: 2,
        backoff: 1,
        internal: true,
        groupedEventsTTL: 10,
        delay: 1000,
        priority: 1,
        jobId: "a",
        removeOnComplete: true,
        lifo: undefined,
      })
    ).toEqual(["removeOnComplete"])
  })

  it("names the deduplication settings other than the id", () => {
    expect(
      unsupportedOptions({
        deduplication: { id: "a", ttl: 1000, extend: true },
        debounce: { id: "a", ttl: 10 },
      })
    ).toEqual(["deduplication.ttl", "deduplication.extend", "debounce.ttl"])
  })
})
