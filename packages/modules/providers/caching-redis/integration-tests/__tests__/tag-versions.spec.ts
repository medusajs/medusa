import { Logger } from "@medusajs/framework/types"
import Redis from "ioredis"
import { RedisCachingProvider } from "../../src/services/redis-cache"

jest.setTimeout(30000)

const PREFIX = "mc-test-versions:"
const LIST_TAG = "Product:list:*"

const loggerMock = {
  warn: jest.fn(),
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
} as unknown as Logger

describe("RedisCachingProvider tag versions", () => {
  let redis: Redis
  let provider: RedisCachingProvider

  beforeAll(async () => {
    redis = new Redis("localhost:6379")
    provider = new RedisCachingProvider(
      {
        redisClient: redis,
        prefix: PREFIX,
        hasher: (value) => value,
        logger: loggerMock,
      },
      { compressionThreshold: 64 }
    )
  })

  afterEach(async () => {
    await provider.flush()
  })

  afterAll(async () => {
    await redis.quit()
  })

  describe("get and set", () => {
    it("returns what was stored, compressed or not", async () => {
      const small = { id: "prod_1" }
      const large = { id: "prod_2", description: "x".repeat(500) }

      await provider.set({
        key: "small",
        data: small,
        tags: ["Product:prod_1"],
      })
      await provider.set({
        key: "large",
        data: large,
        tags: ["Product:prod_2"],
      })

      expect(await provider.get({ key: "small" })).toEqual(small)
      expect(await provider.get({ key: "large" })).toEqual(large)
    })

    it("returns entries without tags", async () => {
      await provider.set({ key: "untagged", data: { id: "a" } })

      expect(await provider.get({ key: "untagged" })).toEqual({ id: "a" })
    })

    it("returns null for a missing key", async () => {
      expect(await provider.get({ key: "missing" })).toBeNull()
    })

    it("expires the entry with its TTL", async () => {
      await provider.set({ key: "a", data: {}, ttl: 100, tags: [LIST_TAG] })

      const ttl = await redis.ttl(`${PREFIX}a`)
      expect(ttl).toBeGreaterThan(0)
      expect(ttl).toBeLessThanOrEqual(100)
    })

    it("keeps an entry without TTL when ttl is 0", async () => {
      await provider.set({ key: "a", data: {}, ttl: 100 })
      await provider.set({ key: "a", data: {}, ttl: 0 })

      expect(await redis.ttl(`${PREFIX}a`)).toBe(-1)
    })

    it("treats entries written by the previous tag index format as misses", async () => {
      await redis.hset(`${PREFIX}legacy`, {
        data: Buffer.concat([Buffer.from([0]), Buffer.from("{}")]),
      })

      expect(await provider.get({ key: "legacy" })).toBeNull()
    })
  })

  describe("clear by tag", () => {
    it("invalidates every entry carrying the tag and keeps the others", async () => {
      await provider.set({
        key: "list",
        data: { v: 1 },
        tags: [LIST_TAG, "Product:prod_1", "Product:prod_2"],
      })
      await provider.set({
        key: "single",
        data: { v: 2 },
        tags: ["Product:prod_2"],
      })
      await provider.set({
        key: "other",
        data: { v: 3 },
        tags: ["Product:prod_3"],
      })

      await provider.clear({ tags: ["Product:prod_2"] })

      expect(await provider.get({ key: "list" })).toBeNull()
      expect(await provider.get({ key: "single" })).toBeNull()
      expect(await provider.get({ key: "other" })).toEqual({ v: 3 })
    })

    it("serves entries written after the clear", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      await provider.clear({ tags: [LIST_TAG] })
      await provider.set({ key: "a", data: { v: 2 }, tags: [LIST_TAG] })

      expect(await provider.get({ key: "a" })).toEqual({ v: 2 })
    })

    it("only invalidates auto-invalidated entries on a strategy clear", async () => {
      await provider.set({ key: "auto", data: { v: 1 }, tags: [LIST_TAG] })
      await provider.set({
        key: "kept",
        data: { v: 2 },
        tags: [LIST_TAG],
        options: { autoInvalidate: false },
      })

      await provider.clear({
        tags: [LIST_TAG],
        options: { autoInvalidate: true },
      })

      expect(await provider.get({ key: "auto" })).toBeNull()
      expect(await provider.get({ key: "kept" })).toEqual({ v: 2 })

      // Still invalidated by an explicit clear
      await provider.clear({ tags: [LIST_TAG] })
      expect(await provider.get({ key: "kept" })).toBeNull()
    })

    it("ignores a clear with options that don't auto-invalidate", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })

      await provider.clear({
        tags: [LIST_TAG],
        options: { autoInvalidate: false },
      })

      expect(await provider.get({ key: "a" })).toEqual({ v: 1 })
    })

    it("does not keep the tags of a previous write of the same key", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: ["Product:prod_1"] })
      await provider.set({ key: "a", data: { v: 2 }, tags: ["Product:prod_2"] })

      await provider.clear({ tags: ["Product:prod_1"] })

      expect(await provider.get({ key: "a" })).toEqual({ v: 2 })
    })

    it("does not keep the options of a previous write of the same key", async () => {
      await provider.set({
        key: "a",
        data: { v: 1 },
        tags: [LIST_TAG],
        options: { autoInvalidate: false },
      })
      await provider.set({ key: "a", data: { v: 2 }, tags: [LIST_TAG] })

      await provider.clear({
        tags: [LIST_TAG],
        options: { autoInvalidate: true },
      })

      expect(await provider.get({ key: "a" })).toBeNull()
    })

    it("invalidates entries whose tag version key expired before the clear", async () => {
      const versionKey = `${PREFIX}tv:${LIST_TAG}`
      const expiresAt = Math.floor(Date.now() / 1000) + 30
      await redis.set(versionKey, `${expiresAt}~short`, "EX", 30)

      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      expect(await provider.get({ key: "a" })).toEqual({ v: 1 })

      // The key expires, so the clear has no version to rotate
      await redis.unlink(versionKey)
      await provider.clear({ tags: [LIST_TAG] })

      expect(await provider.get({ key: "a" })).toBeNull()
    })

    it("revalidates entries in the same scope bucket after a clear and serves them", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: ["Product:prod_1"] })
      await provider.set({ key: "b", data: { v: 2 }, tags: ["Product:prod_2"] })
      const generationsBefore = await redis.hgetall(`${PREFIX}gens`)

      await provider.clear({ tags: ["Product:prod_2"] })
      const generationsAfter = await redis.hgetall(`${PREFIX}gens`)
      expect(generationsAfter).not.toEqual(generationsBefore)

      expect(await provider.get({ key: "a" })).toEqual({ v: 1 })
      expect(await provider.get({ key: "b" })).toBeNull()

      // The revalidated entry records the updated bucket generation
      await new Promise((resolve) => setTimeout(resolve, 50))
      const recorded = JSON.parse((await redis.hget(`${PREFIX}a`, "gen"))!)
      const [bucket, token] = Object.entries(recorded)[0]
      expect(token).toEqual(generationsAfter[bucket])
    })

    it("keeps unrelated scope entries on the fast path when another scope is cleared", async () => {
      await provider.set({ key: "region", data: { v: 1 }, tags: ["Region:reg_1"] })
      await provider.set({ key: "price", data: { v: 2 }, tags: ["Price:price_1"] })

      const regionGenBefore = await redis.hget(`${PREFIX}region`, "gen")
      await provider.clear({ tags: ["Price:price_1"] })

      const spy = jest.spyOn(redis, "hmget")
      expect(await provider.get({ key: "region" })).toEqual({ v: 1 })
      // Fast path never calls hmget for tags/versions
      expect(spy).not.toHaveBeenCalled()
      expect(await redis.hget(`${PREFIX}region`, "gen")).toEqual(regionGenBefore)
      spy.mockRestore()
    })

    it("keeps generations when a clear rotates nothing", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      const generations = await redis.hgetall(`${PREFIX}gens`)

      await provider.clear({ tags: ["Cart:cart_1"] })

      expect(await redis.hgetall(`${PREFIX}gens`)).toEqual(generations)
    })

    it("serves entries again after the generations hash is lost", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      await redis.unlink(`${PREFIX}gens`)

      expect(await provider.get({ key: "a" })).toEqual({ v: 1 })

      await provider.clear({ tags: [LIST_TAG] })
      expect(await provider.get({ key: "a" })).toBeNull()
    })

    it("does not create version keys for tags that were never written", async () => {
      await provider.clear({ tags: ["Product:never-cached"] })

      expect(await redis.exists(`${PREFIX}tv:Product:never-cached`)).toBe(0)
      expect(await redis.exists(`${PREFIX}tvm:Product:never-cached`)).toBe(0)
    })

    it("gives version keys an expiry of at least 7 days for entries with a TTL", async () => {
      await provider.set({ key: "a", data: {}, ttl: 60, tags: [LIST_TAG] })

      const ttl = await redis.ttl(`${PREFIX}tv:${LIST_TAG}`)
      expect(ttl).toBeGreaterThan(7 * 24 * 60 * 60 - 5)
      expect(ttl).toBeLessThanOrEqual(8 * 24 * 60 * 60)
    })

    it("does not trust a newly created generation paired with pre-existing tag versions", async () => {
      await provider.set({ key: "first", data: { v: 1 }, tags: [LIST_TAG] })
      // Simulate generations hash being lost while tag version keys still exist
      await redis.unlink(`${PREFIX}gens`)

      await provider.set({ key: "second", data: { v: 2 }, tags: [LIST_TAG] })

      // Stored bucket generation must be the sentinel until a read revalidates
      const stored = JSON.parse((await redis.hget(`${PREFIX}second`, "gen"))!)
      const [bucket, token] = Object.entries(stored)[0]
      expect(token).toBe("_")
      expect(await provider.get({ key: "second" })).toEqual({ v: 2 })

      await new Promise((resolve) => setTimeout(resolve, 50))
      const updated = JSON.parse((await redis.hget(`${PREFIX}second`, "gen"))!)
      expect(updated[bucket]).toEqual(await redis.hget(`${PREFIX}gens`, bucket))
    })

    it("does not stamp a new generation onto a concurrent overwrite with a different nonce", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: ["Product:prod_1"] })
      const originalNonce = (await redis.hget(`${PREFIX}a`, "w"))!

      // Simulate a concurrent overwrite with an older generation and a new nonce
      await redis.hset(`${PREFIX}a`, { gen: "old-gen", w: "new-nonce" })

      await (redis as any).recordEntryGeneration(
        `${PREFIX}a`,
        "new-gen",
        originalNonce
      )

      expect(await redis.hget(`${PREFIX}a`, "gen")).toBe("old-gen")
    })

    it("returns null without discarding when a concurrent set() rewrites the key during revalidation", async () => {
      await provider.set({ key: "a", data: { v: "stale" }, tags: [LIST_TAG] })
      await provider.clear({ tags: [LIST_TAG] })

      // Intercept the second HMGET (tags/versions/auto/w) and run a concurrent
      // set() before it executes, so the first read saw stale data while the
      // second read sees the newer entry's valid tags/versions.
      const originalHmget = redis.hmget.bind(redis)
      const spy = jest.spyOn(redis, "hmget").mockImplementationOnce((async (
        ...args: Parameters<typeof redis.hmget>
      ) => {
        await provider.set({ key: "a", data: { v: "fresh" }, tags: [LIST_TAG] })
        return originalHmget(...args)
      }) as typeof redis.hmget)

      expect(await provider.get({ key: "a" })).toBeNull()
      spy.mockRestore()

      // The newer write must still be intact and served on the next read
      expect(await provider.get({ key: "a" })).toEqual({ v: "fresh" })
    })

    it("skips recordEntryGeneration when revalidating only because until passed", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      const spy = jest.spyOn(redis as any, "recordEntryGeneration")
      // Force until into the past while keeping gen matching
      await redis.hset(`${PREFIX}a`, "until", "0")

      expect(await provider.get({ key: "a" })).toEqual({ v: 1 })
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it("removes outdated entries when they're read", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      await provider.clear({ tags: [LIST_TAG] })

      expect(await provider.get({ key: "a" })).toBeNull()

      // Removal is fire-and-forget
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(await redis.exists(`${PREFIX}a`)).toBe(0)
    })

    it("clears everything with the wildcard tag", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      await provider.set({ key: "b", data: { v: 2 } })

      await provider.clear({ tags: ["*"] })

      expect(await provider.get({ key: "a" })).toBeNull()
      expect(await provider.get({ key: "b" })).toBeNull()
    })
  })

  describe("clear by key", () => {
    it("deletes only that entry", async () => {
      await provider.set({ key: "a", data: { v: 1 }, tags: [LIST_TAG] })
      await provider.set({ key: "b", data: { v: 2 }, tags: [LIST_TAG] })

      await provider.clear({ key: "a" })

      expect(await provider.get({ key: "a" })).toBeNull()
      expect(await provider.get({ key: "b" })).toEqual({ v: 2 })
      expect(await redis.exists(`${PREFIX}a`)).toBe(0)
    })
  })

  describe("get by tags", () => {
    it("returns the current entries carrying any of the tags", async () => {
      await provider.set({
        key: "a",
        data: { id: "a" },
        tags: ["Product:prod_1", LIST_TAG],
      })
      await provider.set({
        key: "b",
        data: { id: "b" },
        tags: ["Product:prod_2"],
      })
      await provider.set({
        key: "c",
        data: { id: "c" },
        tags: ["Product:prod_3"],
      })

      const results = await provider.get({
        tags: ["Product:prod_1", "Product:prod_2"],
      })

      expect(results).toHaveLength(2)
      expect(results).toEqual(
        expect.arrayContaining([{ id: "a" }, { id: "b" }])
      )
    })

    it("excludes invalidated entries", async () => {
      await provider.set({ key: "a", data: { id: "a" }, tags: [LIST_TAG] })
      await provider.set({ key: "b", data: { id: "b" }, tags: [LIST_TAG] })
      await provider.clear({ tags: [LIST_TAG] })
      await provider.set({ key: "c", data: { id: "c" }, tags: [LIST_TAG] })

      expect(await provider.get({ tags: [LIST_TAG] })).toEqual([{ id: "c" }])
    })

    it("returns an empty array when nothing matches", async () => {
      await provider.set({ key: "a", data: { id: "a" }, tags: [LIST_TAG] })

      expect(await provider.get({ tags: ["Product:none"] })).toEqual([])
    })

    it("walks registries larger than one scan batch", async () => {
      const count = 1200
      await Promise.all(
        Array.from({ length: count }, (_, i) =>
          provider.set({
            key: `entry-${i}`,
            data: { i },
            tags: [i % 2 === 0 ? "Even" : "Odd"],
          })
        )
      )

      const results = await provider.get({ tags: ["Even"] })

      expect(results).toHaveLength(count / 2)
    })
  })

  describe("command count", () => {
    const tagsFor = (count: number) =>
      Array.from({ length: count }, (_, i) => `ProductVariant:variant_${i}`)

    // Counts what this client sends. The server's own counters include the
    // commands of the specs running in parallel.
    const countCommands = async (operation: () => Promise<unknown>) => {
      const sendCommand = jest.spyOn(redis, "sendCommand")
      try {
        await operation()
        return sendCommand.mock.calls.length
      } finally {
        sendCommand.mockRestore()
      }
    }

    it("does not grow with the number of tags of an entry", async () => {
      for (const tagCount of [1, 600]) {
        const tags = tagsFor(tagCount)
        // Version keys are created once per tag, on the first write
        await provider.set({ key: `warm-${tagCount}`, data: {}, tags })

        const setCommands = await countCommands(() =>
          provider.set({ key: `entry-${tagCount}`, data: { v: 1 }, tags })
        )
        const getCommands = await countCommands(() =>
          provider.get({ key: `entry-${tagCount}` })
        )
        const clearCommands = await countCommands(() =>
          provider.clear({
            tags: [LIST_TAG],
            options: { autoInvalidate: true },
          })
        )

        // HMGET gens, MGET versions, HSET, EXPIRE
        expect(setCommands).toBe(4)
        // HMGET entry, HGETALL gens
        expect(getCommands).toBe(2)
        // EVALSHA, and EVAL when the script isn't loaded yet
        expect(clearCommands).toBeLessThanOrEqual(2)
      }
    })

    it("checks tag versions once after a same-scope clear, then skips them again", async () => {
      const tags = tagsFor(600)
      await provider.set({ key: "entry", data: { v: 1 }, tags })
      await provider.set({
        key: "other",
        data: { v: 2 },
        tags: ["ProductVariant:list:*"],
      })

      const clearCommands = await countCommands(() =>
        provider.clear({
          tags: ["ProductVariant:list:*"],
          options: { autoInvalidate: true },
        })
      )
      // EVALSHA, and EVAL when the script isn't loaded yet
      expect(clearCommands).toBeLessThanOrEqual(2)

      const revalidation = await countCommands(async () => {
        await provider.get({ key: "entry" })
        // Wait for the fire-and-forget generation update
        await new Promise((resolve) => setTimeout(resolve, 50))
      })
      // HMGET entry, HGETALL gens, HMGET tags, MGET versions, EVALSHA, and EVAL
      // when the script isn't loaded yet
      expect(revalidation).toBeLessThanOrEqual(6)

      expect(await countCommands(() => provider.get({ key: "entry" }))).toBe(2)
    })

    it("reads only the entry and the generation while nothing changed", async () => {
      const tags = tagsFor(600)
      const data = { v: "x".repeat(100) }
      await provider.set({ key: "entry", data, tags })

      const read = async () => {
        const stats = await redis.info("stats")
        return (
          Number(/total_net_input_bytes:(\d+)/.exec(stats)![1]) +
          Number(/total_net_output_bytes:(\d+)/.exec(stats)![1])
        )
      }

      const before = await read()
      await provider.get({ key: "entry" })
      const after = await read()

      // Excluding the INFO reply itself, which is a few KB; the tag list and
      // versions of 600 tags would be over 20KB
      expect(after - before).toBeLessThan(8000)
    })
  })
})
