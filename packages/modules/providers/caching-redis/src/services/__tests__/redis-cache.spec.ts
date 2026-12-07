import { Logger } from "@medusajs/framework/types"
import { RedisCachingProvider } from "../redis-cache"

const loggerMock = {
  warn: jest.fn(),
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
} as unknown as Logger

const timeoutError = () => new Error("Command timed out")

const createProvider = (redisClient: Record<string, any>) => {
  return new RedisCachingProvider({
    redisClient: {
      status: "ready",
      defineCommand: jest.fn(),
      ...redisClient,
    } as any,
    prefix: "mc:",
    hasher: (key) => `hash:${key}`,
    logger: loggerMock,
  })
}

describe("RedisCachingProvider connection errors", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("returns null without calling Redis when the connection isn't ready", async () => {
    const pipeline = jest.fn()
    const provider = createProvider({ status: "reconnecting", pipeline })

    expect(await provider.get({ key: "a" })).toBeNull()
    expect(pipeline).not.toHaveBeenCalled()
  })

  it("returns null when a read times out", async () => {
    const provider = createProvider({
      pipeline: () => {
        const chain = {
          hmgetBuffer: () => chain,
          hgetall: () => chain,
          exec: jest.fn().mockRejectedValue(timeoutError()),
        }
        return chain
      },
    })

    expect(await provider.get({ key: "a" })).toBeNull()
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.stringContaining("during get operation")
    )
  })

  it("skips the write when reading tag versions times out", async () => {
    const hset = jest.fn()
    const provider = createProvider({
      pipeline: () => {
        const chain = {
          hmget: () => chain,
          mget: () => chain,
          hset,
          exec: jest.fn().mockRejectedValue(timeoutError()),
        }
        return chain
      },
    })

    await provider.set({ key: "a", data: {}, tags: ["tag"] })

    expect(hset).not.toHaveBeenCalled()
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.stringContaining("during set operation")
    )
  })

  it("logs instead of throwing when a clear times out", async () => {
    const provider = createProvider({
      rotateTagVersions: jest.fn().mockRejectedValue(timeoutError()),
    })

    await expect(provider.clear({ tags: ["tag"] })).resolves.toBeUndefined()
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.stringContaining("during clear operation")
    )
  })

  it("rethrows errors that aren't connection errors", async () => {
    const provider = createProvider({
      pipeline: () => {
        const chain = {
          hmgetBuffer: () => chain,
          hgetall: () => chain,
          exec: jest.fn().mockRejectedValue(new Error("WRONGTYPE")),
        }
        return chain
      },
    })

    await expect(provider.get({ key: "a" })).rejects.toThrow("WRONGTYPE")
  })
})

describe("RedisCachingProvider shutdown", () => {
  it("disconnects the Redis client", async () => {
    const disconnect = jest.fn()
    const provider = createProvider({ disconnect })

    await provider.shutdown()

    expect(disconnect).toHaveBeenCalledTimes(1)
  })
})
