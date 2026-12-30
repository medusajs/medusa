import { Logger } from "@medusajs/framework/types"
import { RedisCacheModuleOptions } from "@types"
import { randomBytes } from "crypto"
import { Redis } from "ioredis"
import { createGunzip, createGzip } from "zlib"

/**
 * Written to every entry's `fmt` field. Entries without it were written by an
 * earlier version of this provider, are not tracked by tag versions, and are
 * treated as cache misses.
 */
const ENTRY_FORMAT = "2"

/**
 * A tag version key lives at least this long (in seconds), plus random jitter
 * up to TAG_VERSION_TTL_JITTER, so tags created together don't expire at the
 * same second and trigger synchronized cache misses.
 */
const TAG_VERSION_MIN_TTL = 7 * 24 * 60 * 60
const TAG_VERSION_TTL_JITTER = 24 * 60 * 60

/**
 * An entry stops skipping the tag check this many seconds before its earliest
 * tag version key expires, to absorb clock differences between instances.
 */
const VERSION_EXPIRY_MARGIN = 60

/**
 * How many keys `get({ tags })` scans per round trip.
 */
const ENTRY_SCAN_BATCH_SIZE = 500

/**
 * Number of fixed generation buckets in `{prefix}gens`. Tag scopes (the prefix
 * before `:`, e.g. `Product`, `Price`) are hashed into these buckets so the
 * hash stays bounded (~1.5KB max) and a clear of one entity type doesn't force
 * unrelated cached entries to revalidate.
 */
const GENERATION_BUCKETS = 64

/**
 * Sentinel generation stored for a bucket that was missing during `set()`
 * while other tag version keys already existed (so the read was not a single
 * snapshot). Never matches a real generation token, so the next read
 * revalidates once.
 */
const UNVALIDATED_GENERATION = "_"

/**
 * KEYS[1] is an entry, ARGV[1] a serialized generation map, ARGV[2] the write
 * nonce (`w`) observed when the entry was read. Records the generation only if
 * the entry still holds that exact write, so a concurrent delete can't leave a
 * partial hash behind and a slower concurrent `set()` with older versions
 * can't be stamped with the new generation.
 */
const RECORD_ENTRY_GENERATION_SCRIPT = `
if redis.call('HGET', KEYS[1], 'w') == ARGV[2] then
  redis.call('HSET', KEYS[1], 'gen', ARGV[1])
end
`

/**
 * KEYS[1] is the generations hash (`{prefix}gens`), KEYS[2..n] are tag version
 * keys. ARGV[1] is the new generation token, ARGV[2] is the new version token,
 * ARGV[3] is the version key TTL in seconds, and ARGV[4..n+2] is the bucket id
 * for each corresponding key in KEYS[2..n].
 * Rotates existing version keys and, for each bucket that had a key rotated,
 * updates that bucket in `{prefix}gens` atomically.
 */
const ROTATE_TAG_VERSIONS_SCRIPT = `
local rotated = 0
local bumped = {}
for i = 2, #KEYS do
  if redis.call('SET', KEYS[i], ARGV[2], 'EX', ARGV[3], 'XX') then
    rotated = 1
    local bucket = ARGV[i + 2]
    if not bumped[bucket] then
      bumped[bucket] = true
      redis.call('HSET', KEYS[1], bucket, ARGV[1])
    end
  end
end
return rotated
`

type CustomCommands = {
  recordEntryGeneration(
    keyName: string,
    generation: string,
    writeNonce: string
  ): Promise<unknown>
  rotateTagVersions(
    numberOfKeys: number,
    ...keysAndArgs: (string | number)[]
  ): Promise<number>
}

type EntryMetadata = {
  format: string | null
  tags: string[]
  versions: string[]
  autoInvalidate: boolean
}

/**
 * Redis caching provider using per-tag version tokens + 64-bucket generations.
 *
 * - Each tag has a version key (`tv:{hash}` for auto-invalidating entries,
 *   `tvm:{hash}` for `autoInvalidate: false`). Entries record the versions they
 *   saw on write; `clear({ tags })` rotates those keys without touching entries.
 * - `{prefix}gens` holds up to 64 scope-bucketed generation tokens so `get()`
 *   skips reading an entry's tag list while its buckets haven't changed.
 * - Keeps Redis commands O(1) regardless of tag count (2 on read, 4 on warm
 *   write, ~3 on clear).
 */
export class RedisCachingProvider {
  static identifier = "cache-redis"

  protected redisClient: Redis & CustomCommands
  protected keyNamePrefix: string
  protected defaultTTL: number
  protected compressionThreshold: number
  protected hasher: (key: string) => string
  protected logger: Logger

  constructor(
    {
      redisClient,
      logger,
      prefix,
      hasher,
    }: {
      redisClient: Redis
      prefix: string
      hasher: (key: string) => string
      logger: Logger
    },
    options?: RedisCacheModuleOptions
  ) {
    this.redisClient = redisClient as Redis & CustomCommands
    this.redisClient.defineCommand("recordEntryGeneration", {
      numberOfKeys: 1,
      lua: RECORD_ENTRY_GENERATION_SCRIPT,
    })
    this.redisClient.defineCommand("rotateTagVersions", {
      lua: ROTATE_TAG_VERSIONS_SCRIPT,
    })
    this.keyNamePrefix = prefix
    this.defaultTTL = options?.ttl ?? 3600
    this.compressionThreshold = options?.compressionThreshold ?? 2048
    this.hasher = hasher
    this.logger = logger
  }

  private isConnectionError(error: any): boolean {
    return (
      error.code === "ECONNREFUSED" ||
      error.code === "ENOTFOUND" ||
      error.code === "ETIMEDOUT" ||
      error.code === "ECONNRESET" ||
      error.code === "EPIPE" ||
      error.message?.includes("Connection is closed") ||
      error.message?.includes("connect ECONNREFUSED") ||
      error.message?.includes("connect ETIMEDOUT") ||
      error.message?.includes("Command timed out") ||
      error.message?.includes("Maximum number of retries exceeded") ||
      ["connecting", "reconnecting", "disconnecting", "wait", "end"].includes(
        this.redisClient.status
      )
    )
  }

  private isConnectionHealthy(): boolean {
    return this.redisClient.status === "ready"
  }

  #getKeyName(key: string): string {
    return `${this.keyNamePrefix}${key}`
  }

  #getGenerationsKey(): string {
    return `${this.keyNamePrefix}gens`
  }

  #getVersionKey(hashedTag: string, autoInvalidate: boolean): string {
    return `${this.keyNamePrefix}${autoInvalidate ? "tv" : "tvm"}:${hashedTag}`
  }

  #isInternalKey(keyName: string): boolean {
    return (
      keyName === this.#getGenerationsKey() ||
      keyName.startsWith(`${this.keyNamePrefix}tv:`) ||
      keyName.startsWith(`${this.keyNamePrefix}tvm:`)
    )
  }

  #getGenerationBucket(tag: string): string {
    const colon = tag.indexOf(":")
    const scope = colon === -1 ? tag : tag.slice(0, colon)
    const hashed = this.hasher(scope)
    let acc = 0

    for (let i = 0; i < hashed.length; i++) {
      acc = (acc * 31 + hashed.charCodeAt(i)) >>> 0
    }

    return String(acc % GENERATION_BUCKETS)
  }

  #newToken(): string {
    return randomBytes(6).toString("base64url")
  }

  #getVersionTTL(entryTTL: number): number {
    if (!entryTTL) {
      return 0
    }

    const base = Math.max(entryTTL + 60, TAG_VERSION_MIN_TTL)
    return base + Math.floor(Math.random() * TAG_VERSION_TTL_JITTER)
  }

  #newVersionToken(ttl: number): string {
    const expiresAt = ttl ? Math.floor(Date.now() / 1000) + ttl : 0
    return `${expiresAt}~${this.#newToken()}`
  }

  #getFreshUntil(versions: string[]): string {
    let earliest = Infinity

    for (const version of versions) {
      const expiresAt = Number(version.split("~")[0])
      if (!Number.isFinite(expiresAt)) {
        return "0"
      }
      if (expiresAt > 0) {
        earliest = Math.min(earliest, expiresAt)
      }
    }

    return earliest === Infinity
      ? "inf"
      : String(earliest - VERSION_EXPIRY_MARGIN)
  }

  #isBefore(freshUntil: string | null): boolean {
    if (freshUntil === "inf") {
      return true
    }

    const until = Number(freshUntil)
    return Number.isFinite(until) && Date.now() / 1000 < until
  }

  #parseJson<T>(value: string | null): T | null {
    if (!value) {
      return null
    }

    try {
      return JSON.parse(value) as T
    } catch {
      return null
    }
  }

  #parseGenerationMap(value: string | null): Record<string, string> | null {
    const parsed = this.#parseJson<Record<string, unknown>>(value)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null
    }

    const entries = Object.entries(parsed)
    if (!entries.length || entries.some(([, v]) => typeof v !== "string")) {
      return null
    }

    return parsed as Record<string, string>
  }

  #parseMetadata(
    format: string | null,
    tags: string | null,
    versions: string | null,
    auto: string | null
  ): EntryMetadata {
    const parsedTags = this.#parseJson<string[]>(tags)
    const parsedVersions = this.#parseJson<string[]>(versions)

    return {
      format,
      tags: Array.isArray(parsedTags) ? parsedTags : [],
      versions: Array.isArray(parsedVersions) ? parsedVersions : [],
      autoInvalidate: auto !== "0",
    }
  }

  async #execPipeline(
    pipeline: ReturnType<Redis["pipeline"]>
  ): Promise<unknown[]> {
    const results = (await pipeline.exec()) ?? []
    const failed = results.find(([error]) => error)
    if (failed) {
      throw failed[0]
    }
    return results.map(([, reply]) => reply)
  }

  async #areCurrent(entries: EntryMetadata[]): Promise<boolean[]> {
    const versionKeys = new Set<string>()

    for (const entry of entries) {
      for (const tag of entry.tags) {
        versionKeys.add(this.#getVersionKey(tag, entry.autoInvalidate))
      }
    }

    const keys = Array.from(versionKeys)
    const currentVersions = new Map<string, string | null>()

    if (keys.length) {
      const values = await this.redisClient.mget(...keys)
      keys.forEach((key, index) => currentVersions.set(key, values[index]))
    }

    return entries.map((entry) => {
      if (
        entry.format !== ENTRY_FORMAT ||
        entry.tags.length !== entry.versions.length
      ) {
        return false
      }

      return entry.tags.every(
        (tag, index) =>
          currentVersions.get(
            this.#getVersionKey(tag, entry.autoInvalidate)
          ) === entry.versions[index]
      )
    })
  }

  #discardEntries(keyNames: string[]): void {
    if (keyNames.length) {
      this.redisClient.unlink(...keyNames).catch(() => {})
    }
  }

  async #resolveVersions(
    buckets: string[],
    hashedTags: string[],
    autoInvalidate: boolean,
    entryTTL: number
  ): Promise<{ generation: string; versions: string[] } | null> {
    const generationsKey = this.#getGenerationsKey()
    const versionKeys = hashedTags.map((tag) =>
      this.#getVersionKey(tag, autoInvalidate)
    )

    const [genReply, versionReply] = await this.#execPipeline(
      this.redisClient
        .pipeline()
        .hmget(generationsKey, ...buckets)
        .mget(...versionKeys)
    )

    const genValues = (genReply as (string | null)[]) ?? []
    const versionValues = (versionReply as (string | null)[]) ?? []

    if (
      genValues.length !== buckets.length ||
      versionValues.length !== versionKeys.length
    ) {
      return null
    }

    const missingBuckets = buckets
      .map((_, i) => (genValues[i] === null ? i : -1))
      .filter((i) => i !== -1)
    const missingVersions = versionKeys
      .map((_, i) => (versionValues[i] === null ? i : -1))
      .filter((i) => i !== -1)

    const anyVersionExisted = missingVersions.length < versionKeys.length

    if (missingBuckets.length || missingVersions.length) {
      const pipeline = this.redisClient.pipeline()

      for (const i of missingBuckets) {
        pipeline.hsetnx(generationsKey, buckets[i], this.#newToken())
      }

      for (const i of missingVersions) {
        const versionTTL = this.#getVersionTTL(entryTTL)
        if (versionTTL) {
          pipeline.set(
            versionKeys[i],
            this.#newVersionToken(versionTTL),
            "EX",
            versionTTL,
            "NX"
          )
        } else {
          pipeline.set(versionKeys[i], this.#newVersionToken(0), "NX")
        }
      }

      // Read back in the same round trip: a concurrent writer may have won NX
      if (missingBuckets.length) {
        pipeline.hmget(
          generationsKey,
          ...missingBuckets.map((i) => buckets[i])
        )
      }
      if (missingVersions.length) {
        pipeline.mget(...missingVersions.map((i) => versionKeys[i]))
      }

      const replies = await this.#execPipeline(pipeline)

      if (missingVersions.length) {
        const createdVersions = replies.pop()
        if (!Array.isArray(createdVersions)) {
          return null
        }
        missingVersions.forEach((index, i) => {
          versionValues[index] = createdVersions[i]
        })
      }

      if (missingBuckets.length) {
        const createdGens = replies.pop()
        if (!Array.isArray(createdGens)) {
          return null
        }
        missingBuckets.forEach((index, i) => {
          genValues[index] = createdGens[i]
        })
      }
    }

    if (
      genValues.some((v) => v === null) ||
      versionValues.some((v) => v === null)
    ) {
      return null
    }

    const missingBucketSet = new Set(missingBuckets)
    const generationMap: Record<string, string> = {}

    buckets.forEach((bucket, index) => {
      // Never pair a bucket read in round trip 2 with version keys from round
      // trip 1: force the next read to revalidate once instead.
      generationMap[bucket] =
        anyVersionExisted && missingBucketSet.has(index)
          ? UNVALIDATED_GENERATION
          : (genValues[index] as string)
    })

    return {
      generation: JSON.stringify(generationMap),
      versions: versionValues as string[],
    }
  }

  async #compressData(data: string): Promise<Buffer> {
    if (data.length <= this.compressionThreshold) {
      const buffer = Buffer.from(data, "utf8")
      const prefix = Buffer.from([0]) // 0 = uncompressed
      return Buffer.concat([prefix, buffer])
    }

    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = []
      const gzip = createGzip()

      gzip.on("data", (chunk) => chunks.push(chunk))
      gzip.on("end", () => {
        const compressedBuffer = Buffer.concat(chunks)
        const prefix = Buffer.from([1]) // 1 = compressed
        resolve(Buffer.concat([prefix, compressedBuffer]))
      })
      gzip.on("error", (error) => {
        const buffer = Buffer.from(data, "utf8")
        const prefix = Buffer.from([0])
        resolve(Buffer.concat([prefix, buffer]))
      })

      gzip.write(data, "utf8")
      gzip.end()
    })
  }

  async #decompressData(buffer: Buffer): Promise<string> {
    if (buffer.length === 0) {
      return ""
    }

    const formatByte = buffer[0]
    const dataBuffer = buffer.subarray(1)

    if (formatByte === 0) {
      // Uncompressed
      return dataBuffer.toString("utf8")
    }

    if (formatByte === 1) {
      // Compressed with gzip
      return new Promise((resolve, reject) => {
        const chunks: Buffer[] = []
        const gunzip = createGunzip()

        gunzip.on("data", (chunk) => chunks.push(chunk))
        gunzip.on("end", () => {
          const decompressed = Buffer.concat(chunks).toString("utf8")
          resolve(decompressed)
        })
        gunzip.on("error", (error) => {
          // Fallback: return as-is if decompression fails
          resolve(dataBuffer.toString("utf8"))
        })

        gunzip.write(dataBuffer)
        gunzip.end()
      })
    }

    // Unknown format, return as UTF-8
    return buffer.toString("utf8")
  }

  async get({ key, tags }: { key?: string; tags?: string[] }): Promise<any> {
    if (!this.isConnectionHealthy()) {
      return null
    }

    try {
      if (key) {
        return await this.#getByKey(this.#getKeyName(key))
      }

      if (tags?.length) {
        return await this.#getByTags(tags)
      }
    } catch (error) {
      if (this.isConnectionError(error)) {
        this.logger.warn(
          `[redis-cache] Redis connection error during get operation, returning empty array to trigger fallback to original data source. Error: ${
            error?.message ?? error
          }`
        )
        return null
      }
      throw error
    }

    return null
  }

  async #getByKey(keyName: string): Promise<any> {
    const [entryFields, gensReply] = await this.#execPipeline(
      this.redisClient
        .pipeline()
        .hmgetBuffer(keyName, "data", "fmt", "gen", "until", "w")
        .hgetall(this.#getGenerationsKey())
    )

    const [data, format, entryGeneration, freshUntil, entryWriteNonce] =
      entryFields as (Buffer | null)[]
    const currentGenerations =
      (gensReply as Record<string, string> | null) ?? {}

    if (!data || format?.toString("utf8") !== ENTRY_FORMAT) {
      return null
    }

    const recorded = entryGeneration?.toString("utf8") ?? null
    const recordedMap =
      recorded === "" ? null : this.#parseGenerationMap(recorded)
    const bucketsMatch =
      recordedMap !== null &&
      Object.entries(recordedMap).every(
        ([bucket, token]) => currentGenerations[bucket] === token
      )
    const isFresh =
      recorded === "" ||
      (bucketsMatch && this.#isBefore(freshUntil?.toString("utf8") ?? null))

    if (!isFresh) {
      const writeNonce = entryWriteNonce?.toString("utf8") ?? null
      const [tags, versions, auto, currentWriteNonce] =
        await this.redisClient.hmget(keyName, "tags", "versions", "auto", "w")

      // A concurrent set() rewrote the key between the two round trips, so the
      // data from the first read no longer matches these tags/versions. Treat
      // as a miss without discarding the newer entry.
      if (!writeNonce || currentWriteNonce !== writeNonce) {
        return null
      }

      const [isCurrent] = await this.#areCurrent([
        this.#parseMetadata(ENTRY_FORMAT, tags, versions, auto),
      ])

      if (!isCurrent) {
        this.#discardEntries([keyName])
        return null
      }

      if (recordedMap && !bucketsMatch) {
        const buckets = Object.keys(recordedMap)
        if (buckets.every((b) => currentGenerations[b] !== undefined)) {
          const nextMap = Object.fromEntries(
            buckets.map((b) => [b, currentGenerations[b]])
          )
          this.redisClient
            .recordEntryGeneration(keyName, JSON.stringify(nextMap), writeNonce)
            .catch(() => {})
        }
      }
    }

    return JSON.parse(await this.#decompressData(data))
  }

  /**
   * There is no index of entries per tag, so this scans all keys under the
   * prefix in batches. Its cost grows with the number of cached entries.
   */
  async #getByTags(tags: string[]): Promise<any[]> {
    const wantedTags = new Set(tags.map((tag) => this.hasher(tag)))
    const pattern = `${this.keyNamePrefix}*`
    const seen = new Set<string>()
    const results: any[] = []
    let cursor = "0"

    do {
      const [nextCursor, scannedKeys] = await this.redisClient.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        ENTRY_SCAN_BATCH_SIZE
      )
      cursor = nextCursor

      const keyNames: string[] = []

      for (const keyName of scannedKeys) {
        // SCAN can return a key more than once; skip version and generation keys
        if (!this.#isInternalKey(keyName) && !seen.has(keyName)) {
          seen.add(keyName)
          keyNames.push(keyName)
        }
      }

      if (!keyNames.length) {
        continue
      }

      const metadataPipeline = this.redisClient.pipeline()
      keyNames.forEach((keyName) => {
        metadataPipeline.hmget(keyName, "fmt", "tags", "versions", "auto")
      })
      const metadataResults = (await metadataPipeline.exec()) ?? []

      const candidates: { keyName: string; metadata: EntryMetadata }[] = []

      keyNames.forEach((keyName, index) => {
        const [error, fields] = metadataResults[index] ?? []
        if (error || !fields) {
          return
        }

        const [format, entryTags, versions, auto] = fields as (string | null)[]
        const metadata = this.#parseMetadata(format, entryTags, versions, auto)

        if (metadata.tags.some((tag) => wantedTags.has(tag))) {
          candidates.push({ keyName, metadata })
        }
      })

      if (!candidates.length) {
        continue
      }

      const current = await this.#areCurrent(
        candidates.map(({ metadata }) => metadata)
      )
      const currentKeyNames = candidates
        .filter((_, index) => current[index])
        .map(({ keyName }) => keyName)

      this.#discardEntries(
        candidates
          .filter((_, index) => !current[index])
          .map(({ keyName }) => keyName)
      )

      if (!currentKeyNames.length) {
        continue
      }

      const dataPipeline = this.redisClient.pipeline()
      currentKeyNames.forEach((keyName) => {
        dataPipeline.hgetBuffer(keyName, "data")
      })
      const dataResults = (await dataPipeline.exec()) ?? []

      const decoded = await Promise.all(
        dataResults.map(async ([error, buffer]) => {
          if (error || !buffer) {
            return null
          }

          try {
            return JSON.parse(await this.#decompressData(buffer as Buffer))
          } catch (e) {
            // If JSON parsing fails, skip this entry (corrupted data)
            this.logger.warn(
              `[redis-cache] Skipping corrupted cache entry: ${e.message}`
            )
            return null
          }
        })
      )

      results.push(...decoded.filter(Boolean))
    } while (cursor !== "0")

    return results
  }

  async set({
    key,
    data,
    ttl,
    tags,
    options,
  }: {
    key: string
    data: object
    ttl?: number
    tags?: string[]
    options?: {
      autoInvalidate?: boolean
    }
  }): Promise<void> {
    try {
      const keyName = this.#getKeyName(key)
      const effectiveTTL = ttl ?? this.defaultTTL
      const autoInvalidate = options?.autoInvalidate ?? true
      const rawTags = tags ?? []
      const hashedTags = Array.from(
        new Set(rawTags.map((tag) => this.hasher(tag)))
      )
      const buckets = Array.from(
        new Set(rawTags.map((tag) => this.#getGenerationBucket(tag)))
      )

      const [finalData, resolved] = await Promise.all([
        this.#compressData(JSON.stringify(data)),
        // An entry without tags records an empty generation: it is always fresh
        hashedTags.length
          ? this.#resolveVersions(
              buckets,
              hashedTags,
              autoInvalidate,
              effectiveTTL
            )
          : Promise.resolve({ generation: "", versions: [] as string[] }),
      ])

      if (!resolved) {
        return
      }

      const pipeline = this.redisClient.pipeline()

      // One HSET replaces every field, so a rewrite never keeps the previous
      // entry's tags or options
      pipeline.hset(keyName, {
        data: finalData,
        fmt: ENTRY_FORMAT,
        gen: resolved.generation,
        until: this.#getFreshUntil(resolved.versions),
        w: this.#newToken(),
        tags: JSON.stringify(hashedTags),
        versions: JSON.stringify(resolved.versions),
        auto: autoInvalidate ? "1" : "0",
      })

      if (effectiveTTL) {
        pipeline.expire(keyName, effectiveTTL)
      } else {
        pipeline.persist(keyName)
      }

      await pipeline.exec()
    } catch (error) {
      if (this.isConnectionError(error)) {
        this.logger.warn(
          `[redis-cache] Redis connection error during set operation, relying on IORedis retry mechanism. Error: ${
            error?.message ?? error
          }`
        )
        return
      }
      throw error
    }
  }

  async clear({
    key,
    tags,
    options,
  }: {
    key?: string
    tags?: string[]
    options?: {
      autoInvalidate?: boolean
    }
  }): Promise<void> {
    try {
      if (key) {
        await this.redisClient.unlink(this.#getKeyName(key))
        return
      }

      if (tags?.length) {
        // Handle wildcard tag to clear all cache data
        if (tags.includes("*")) {
          await this.flush()
          return
        }

        if (options && options.autoInvalidate !== true) {
          return
        }

        // A strategy clear (autoInvalidate) only rotates the versions checked
        // by auto-invalidating entries. An explicit clear (no options) rotates
        // both, so it also invalidates entries that opted out.
        // The token carries its key's expiry, so the key gets a new TTL instead
        // of keeping one the token doesn't describe.
        const versionTTL = this.#getVersionTTL(TAG_VERSION_MIN_TTL)
        const token = this.#newVersionToken(versionTTL)
        const versionKeys: string[] = []
        const keyBuckets: string[] = []
        const seenHashed = new Set<string>()

        tags.forEach((tag) => {
          const hashedTag = this.hasher(tag)
          if (seenHashed.has(hashedTag)) {
            return
          }
          seenHashed.add(hashedTag)

          const bucket = this.#getGenerationBucket(tag)
          versionKeys.push(this.#getVersionKey(hashedTag, true))
          keyBuckets.push(bucket)
          if (!options) {
            versionKeys.push(this.#getVersionKey(hashedTag, false))
            keyBuckets.push(bucket)
          }
        })

        // Atomically rotate existing version keys (XX) and, for each bucket
        // that had a key rotated, update that bucket in `{prefix}gens`.
        await this.redisClient.rotateTagVersions(
          versionKeys.length + 1,
          this.#getGenerationsKey(),
          ...versionKeys,
          this.#newToken(),
          token,
          versionTTL,
          ...keyBuckets
        )
      }
    } catch (error) {
      if (this.isConnectionError(error)) {
        this.logger.warn(
          `[redis-cache] Redis connection error during clear operation, relying on IORedis retry mechanism. Error: ${
            error?.message ?? error
          }`
        )
        return
      }
      throw error
    }
  }

  async flush(): Promise<void> {
    try {
      // Use SCAN to find ALL keys with our prefix and delete them
      // This includes entries, tag version keys and the generation key
      const pattern = `${this.keyNamePrefix}*`
      let cursor = "0"

      do {
        const result = await this.redisClient.scan(
          cursor,
          "MATCH",
          pattern,
          "COUNT",
          1000
        )
        cursor = result[0]
        const keys = result[1]

        if (keys.length) {
          await this.redisClient.unlink(...keys)
        }
      } while (cursor !== "0")
    } catch (error) {
      if (this.isConnectionError(error)) {
        this.logger.warn(
          `[redis-cache] Redis connection error during flush operation, relying on IORedis retry mechanism. Error: ${
            error?.message ?? error
          }`
        )
        return
      }
      throw error
    }
  }

  async shutdown(): Promise<void> {
    this.redisClient.disconnect()
  }
}
