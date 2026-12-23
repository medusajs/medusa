import type { Event, Subscriber } from "@medusajs/framework/types"
import { FeatureFlag, Modules } from "@medusajs/framework/utils"
import { DefaultCacheStrategy } from "../strategy"

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("DefaultCacheStrategy invalidation", () => {
  let handleEvent: Subscriber
  let clear: jest.Mock
  let logger: { error: jest.Mock }
  let strategy: DefaultCacheStrategy

  const event = (name: string, id: string): Event => ({
    name,
    data: { id },
  })

  beforeEach(async () => {
    FeatureFlag.setFlag("caching", true)

    clear = jest.fn().mockResolvedValue(undefined)
    logger = { error: jest.fn() }
    const eventBus = {
      subscribe: jest.fn((_event, subscriber) => {
        handleEvent = subscriber
      }),
    }

    strategy = new DefaultCacheStrategy(
      {
        hasher: (data: string) => data,
        logger,
        [Modules.EVENT_BUS]: eventBus,
      } as any,
      { clear } as any
    )
    await strategy.onApplicationStart({ getTypeMap: () => ({}) } as any, [])
  })

  it("clears the tags of events handled in the same turn once, deduplicated", async () => {
    await Promise.all([
      handleEvent(event("product.product.updated", "prod_1")),
      handleEvent(event("product.product.updated", "prod_2")),
      handleEvent(event("product.product_variant.created", "variant_1")),
    ])

    expect(clear).toHaveBeenCalledTimes(1)
    expect(clear).toHaveBeenCalledWith({
      tags: [
        "Product:prod_1",
        "Product:list:*",
        "Product:prod_2",
        "ProductVariant:variant_1",
        "ProductVariant:list:*",
      ],
      options: { autoInvalidate: true },
    })
  })

  it("resolves the handler only once its tags are cleared", async () => {
    let finishClear!: () => void
    clear.mockReturnValue(
      new Promise<void>((resolve) => (finishClear = resolve))
    )

    let handled = false
    const handling = handleEvent(event("product.product.updated", "prod_1"))
    void handling.then(() => (handled = true))

    await flush()
    await flush()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(handled).toBe(false)

    finishClear()
    await handling
    expect(handled).toBe(true)
  })

  it("uses separate clears for events handled in separate turns", async () => {
    await handleEvent(event("product.product.updated", "prod_1"))
    await handleEvent(event("product.product.updated", "prod_2"))

    expect(clear).toHaveBeenCalledTimes(2)
    expect(clear.mock.calls[1][0].tags).toEqual([
      "Product:prod_2",
      "Product:list:*",
    ])
  })

  it("starts the clear before the event loop moves on", async () => {
    void handleEvent(event("product.product.updated", "prod_1"))

    await new Promise<void>((resolve) => process.nextTick(resolve))
    for (let i = 0; i < 20; i++) {
      await Promise.resolve()
    }

    expect(clear).toHaveBeenCalledTimes(1)
  })

  it("clears the events handled during a running clear together once it's done", async () => {
    let finishClear!: () => void
    clear.mockReturnValueOnce(
      new Promise<void>((resolve) => (finishClear = resolve))
    )

    const first = handleEvent(event("product.product.updated", "prod_1"))
    await flush()
    expect(clear).toHaveBeenCalledTimes(1)

    const others = Promise.all([
      handleEvent(event("product.product.updated", "prod_2")),
      handleEvent(event("product.product.updated", "prod_3")),
    ])
    await flush()
    expect(clear).toHaveBeenCalledTimes(1)

    finishClear()
    await Promise.all([first, others])

    expect(clear).toHaveBeenCalledTimes(2)
    expect(clear.mock.calls[1][0].tags).toEqual([
      "Product:prod_2",
      "Product:list:*",
      "Product:prod_3",
    ])
  })

  it("splits a large batch into clears of at most 1000 tags", async () => {
    await Promise.all(
      Array.from({ length: 1500 }, (_, i) =>
        handleEvent(event("product.product.deleted", `prod_${i}`))
      )
    )

    // 1500 ids plus the one list tag
    expect(clear).toHaveBeenCalledTimes(2)
    expect(clear.mock.calls[0][0].tags).toHaveLength(1000)
    expect(clear.mock.calls[1][0].tags).toHaveLength(501)
  })

  it("logs a failed clear once, keeps clearing the batch and resolves the handlers", async () => {
    clear.mockRejectedValueOnce(new Error("boom"))

    await expect(
      Promise.all(
        Array.from({ length: 1500 }, (_, i) =>
          handleEvent(event("product.product.deleted", `prod_${i}`))
        )
      )
    ).resolves.toBeDefined()

    expect(clear).toHaveBeenCalledTimes(2)
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      "Failed to invalidate cache tags: boom"
    )
  })

  it("clears pending tags before shutting down", async () => {
    void handleEvent(event("product.product.updated", "prod_1"))

    await strategy.onApplicationShutdown()

    expect(clear).toHaveBeenCalledTimes(1)
  })
})
