import {
  ContainerRegistrationKeys,
  createMedusaContainer,
} from "@medusajs/framework/utils"
import { asValue } from "awilix"
import {
  CachingDefaultProvider,
  CachingProviderRegistrationPrefix,
} from "@types"
import { MemoryCachingProvider } from "../../providers/memory-cache"
import providersLoader from "../providers"

describe("caching providers loader", () => {
  const createTestContainer = () => {
    const container = createMedusaContainer()
    const logger = {
      warn: jest.fn(),
      info: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    }
    container.register(ContainerRegistrationKeys.LOGGER, asValue(logger))
    container.register("hasher", asValue((k: string) => k))
    return { container, logger }
  }

  it("enables the built-in memory cache by default without warning when no providers are configured", async () => {
    const { container, logger } = createTestContainer()

    await providersLoader({
      container,
      options: {},
    } as any)

    expect(container.resolve(CachingDefaultProvider)).toBe(
      MemoryCachingProvider.identifier
    )
    const provider = container.resolve<MemoryCachingProvider>(
      CachingProviderRegistrationPrefix + MemoryCachingProvider.identifier
    )
    expect(provider).toBeInstanceOf(MemoryCachingProvider)
    expect(logger.warn).not.toHaveBeenCalled()

    await provider.shutdown()
  })

  it("throws when no providers are configured and in_memory is explicitly disabled", async () => {
    const { container } = createTestContainer()

    await expect(
      providersLoader({
        container,
        options: {
          in_memory: { enable: false },
        },
      } as any)
    ).rejects.toThrow(
      "[caching-module]: No providers have been configured and the built in memory cache has not been enabled."
    )
  })
})
