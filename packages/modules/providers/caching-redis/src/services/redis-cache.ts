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
 * Caching provider backed by Redis.
 *
 * Tag invalidation uses version tokens instead of an index of entries per tag:
 *
 * - Every tag has a version key holding a random token. An entry stores its tags
 *   and the token each tag had when the entry was written.
 * - Clearing a tag replaces its token, which invalidates every entry that
 *   recorded the old one. Entries are not deleted; they are treated as misses
 *   and expire with their TTL (or are removed when next read).
 * - A missing version key (expired or evicted) never matches a stored token, so
 *   losing one can only cause misses, never serve stale data.
 *
 * Checking every tag on every read would make reads as large as the entry's tag
 * list, so a global generation token sits in front of the tag versions. A clear
 * that rotates at least one existing tag version also replaces the generation.
 * An entry records the generation it was last validated at: while it still
 * matches, no tag version has changed and the entry is served without reading
 * them. Otherwise the read checks the tag versions once and, if the entry is
 * still current, records the new generation.
 *
 * This keeps the number of Redis commands per operation constant: a read is
 * 2 commands (5 the first time after a relevant clear) and a write about 4,
 * however many tags an entry has. Indexing every entry under every tag cost one
 * or more commands per tag, and an entry computed from a product list carries
 * hundreds of tags.
 *
 * Each tag has two version keys, because entries saved with
 * `autoInvalidate: false` must survive strategy-driven clears but not explicit
 * ones. Entries that auto-invalidate check `tv:{tag}`, rotated by every clear.
 * Entries that opted out check `tvm:{tag}`, rotated only by explicit clears.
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
    // Registered once so ioredis runs them through EVALSHA instead of sending
    // the script bodies on every call
    this.redisClient.defineCommand("recordEntryGeneration", {
      numberOfKeys: 1,
      lua: RECORD_ENTRY_GENERATION_SCRIPT,
    })
    this.redisClient.defineCommand("rotateTagVersions", {
      lua: ROTATE_TAG_VERSIONS_SCRIPT,
    })
    this.keyNamePrefix = prefix
    this.defaultTTL = options?.ttl ?? 3600 // 1 hour default
    this.compressionThreshold = options?.compressionThreshold ?? 2048 // 2KB default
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

  /**
   * Version key checked by entries that auto-invalidate (the default).
   */
  #getAutoVersionKey(hashedTag: string): string {
    return `${this.keyNamePrefix}tv:${hashedTag}`
  }

  /**
   * Version key checked by entries saved with `autoInvalidate: false`.
   */
  #getManualVersionKey(hashedTag: string): string {
    return `${this.keyNamePrefix}tvm:${hashedTag}`
  }

  #getVersionKeys(hashedTags: string[], autoInvalidate: boolean): string[] {
    return hashedTags.map((hashedTag) =>
      autoInvalidate
        ? this.#getAutoVersionKey(hashedTag)
        : this.#getManualVersionKey(hashedTag)
    )
  }

  #isInternalKey(keyName: string): boolean {
    return (
      keyName === this.#getGenerationsKey() ||
      keyName.startsWith(`${this.keyNamePrefix}tv:`) ||
      keyName.startsWith(`${this.keyNamePrefix}tvm:`)
    )
  }

  /**
   * Hash of generation tokens keyed by bucket id (`0..63`). A clear only
   * updates the bucket(s) of tags whose version actually rotated, so unrelated
   * cached entries keep taking the fast path.
   */
  #getGenerationsKey(): string {
    return `${this.keyNamePrefix}gens`
  }

  /**
   * Maps a tag's scope (prefix before `:`, e.g. `Product`, `Price`) into one
   * of `GENERATION_BUCKETS` fixed buckets so `{prefix}gens` stays bounded.
   */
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

  /**
   * TTL for a tag version key in seconds, with random jitter so version keys
   * created together do not all expire at the exact same second.
   */
  #getVersionTTL(entryTTL: number): number {
    if (!entryTTL) {
      return 0
    }

    const base = Math.max(entryTTL + 60, TAG_VERSION_MIN_TTL)
    const jitter = Math.floor(Math.random() * TAG_VERSION_TTL_JITTER)
    return base + jitter
  }

  /**
   * A tag version token: `{expiry}~{random}`, where expiry is when its key
   * expires in epoch seconds (0 = never). Entries use it to know when the key
   * may be gone, since a clear can't rotate a key that no longer exists.
   */
  #newVersionToken(ttl: number): string {
    const expiresAt = ttl ? Math.floor(Date.now() / 1000) + ttl : 0
    return `${expiresAt}~${this.#newToken()}`
  }

  /**
   * Epoch seconds until which an entry with these version tokens may skip the
   * tag check: just before the first of its tag version keys expires.
   */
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

  #parseJsonArray(value: string | null): string[] {
    if (!value) {
      return []
    }

    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  #parseGenerationMap(value: string | null): Record<string, string> | null {
    if (!value) {
      return null
    }

    try {
      const parsed = JSON.parse(value)
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null
      }

      const entries = Object.entries(parsed)
      if (!entries.length) {
        return null
      }

      for (const [, token] of entries) {
        if (typeof token !== "string") {
          return null
        }
      }

      return parsed as Record<string, string>
    } catch {
      return null
    }
  }

  #parseMetadata(
    format: string | null,
    tags: string | null,
    versions: string | null,
    options: string | null
  ): EntryMetadata {
    let autoInvalidate = true

    if (options) {
      try {
        autoInvalidate = JSON.parse(options).autoInvalidate ?? true
      } catch {
        // Unparseable options fall back to the default
      }
    }

    return {
      format,
      tags: this.#parseJsonArray(tags),
      versions: this.#parseJsonArray(versions),
      autoInvalidate,
    }
  }

  /**
   * Whether every tag of each entry still has the version the entry recorded.
   * Reads the version keys of all entries with one MGET.
   */
  async #areCurrent(entries: EntryMetadata[]): Promise<boolean[]> {
    const versionKeys = new Set<string>()

    entries.forEach((entry) => {
      this.#getVersionKeys(entry.tags, entry.autoInvalidate).forEach((key) =>
        versionKeys.add(key)
      )
    })

    const keys = Array.from(versionKeys)
    const currentVersions = new Map<string, string | null>()

    if (keys.length) {
      const values = await this.redisClient.mget(...keys)
      keys.forEach((key, index) => currentVersions.set(key, values[index]))
    }

    return entries.map((entry) => {
      if (entry.format !== ENTRY_FORMAT) {
        return false
      }

      if (entry.tags.length !== entry.versions.length) {
        return false
      }

      const versionKeys_ = this.#getVersionKeys(
        entry.tags,
        entry.autoInvalidate
      )

      return versionKeys_.every(
        (key, index) => currentVersions.get(key) === entry.versions[index]
      )
    })
  }

  /**
   * Delete entries found to be outdated, so they don't hold memory until their
   * TTL. Failures are ignored: the entries are already treated as misses.
   */
  #discardEntries(keyNames: string[]): void {
    if (!keyNames.length) {
      return
    }

    this.redisClient.unlink(...keyNames).catch(() => {})
  }

  /**
   * Current bucket generations and version token of each tag, read in one
   * pipeline so they are a consistent snapshot. Creates any missing bucket
   * fields or version keys. Returns null if a value could not be read, in
   * which case the entry must not be written.
   */
  async #resolveVersions(
    buckets: string[],
    hashedTags: string[],
    autoInvalidate: boolean,
    entryTTL: number
  ): Promise<{ generation: string; versions: string[] } | null> {
    const generationsKey = this.#getGenerationsKey()
    const versionKeys = this.#getVersionKeys(hashedTags, autoInvalidate)

    const readResults = await this.redisClient
      .pipeline()
      .hmget(generationsKey, ...buckets)
      .mget(...versionKeys)
      .exec()

    const readFailed = readResults?.find(([error]) => error)
    if (readFailed) {
      throw readFailed[0]
    }

    const genValues = (readResults?.[0]?.[1] as (string | null)[]) ?? []
    const versionValues = (readResults?.[1]?.[1] as (string | null)[]) ?? []

    if (
      genValues.length !== buckets.length ||
      versionValues.length !== versionKeys.length
    ) {
      return null
    }

    const missingBucketIndices = buckets
      .map((_, index) => (genValues[index] === null ? index : -1))
      .filter((index) => index !== -1)
    const missingVersionIndices = versionKeys
      .map((_, index) => (versionValues[index] === null ? index : -1))
      .filter((index) => index !== -1)

    const anyVersionExisted =
      missingVersionIndices.length < versionKeys.length

    if (missingBucketIndices.length || missingVersionIndices.length) {
      const pipeline = this.redisClient.pipeline()

      missingBucketIndices.forEach((index) => {
        pipeline.hsetnx(generationsKey, buckets[index], this.#newToken())
      })

      missingVersionIndices.forEach((index) => {
        const versionTTL = this.#getVersionTTL(entryTTL)
        if (versionTTL) {
          pipeline.set(
            versionKeys[index],
            this.#newVersionToken(versionTTL),
            "EX",
            versionTTL,
            "NX"
          )
        } else {
          pipeline.set(versionKeys[index], this.#newVersionToken(0), "NX")
        }
      })

      // Read back in the same round trip: a concurrent writer may have won NX
      const genReadIndex = missingBucketIndices.length
        ? missingBucketIndices.length + missingVersionIndices.length
        : -1
      if (missingBucketIndices.length) {
        pipeline.hmget(
          generationsKey,
          ...missingBucketIndices.map((index) => buckets[index])
        )
      }

      const versionReadIndex = missingVersionIndices.length
        ? missingBucketIndices.length +
          missingVersionIndices.length +
          (missingBucketIndices.length ? 1 : 0)
        : -1
      if (missingVersionIndices.length) {
        pipeline.mget(
          ...missingVersionIndices.map((index) => versionKeys[index])
        )
      }

      const results = await pipeline.exec()
      const writeFailed = results?.find(([error]) => error)
      if (writeFailed) {
        throw writeFailed[0]
      }

      if (genReadIndex !== -1) {
        const createdGens = results?.[genReadIndex]?.[1]
        if (!Array.isArray(createdGens)) {
          return null
        }
        missingBucketIndices.forEach((index, i) => {
          genValues[index] = createdGens[i]
        })
      }

      if (versionReadIndex !== -1) {
        const createdVersions = results?.[versionReadIndex]?.[1]
        if (!Array.isArray(createdVersions)) {
          return null
        }
        missingVersionIndices.forEach((index, i) => {
          versionValues[index] = createdVersions[i]
        })
      }
    }

    if (
      genValues.some((value) => value === null) ||
      versionValues.some((value) => value === null)
    ) {
      return null
    }

    const missingBucketSet = new Set(missingBucketIndices)
    const generationMap: Record<string, string> = {}

    buckets.forEach((bucket, index) => {
      // If this bucket was created/read in the second round trip while some
      // version keys were read in the first, a concurrent clear could have
      // rotated one of those versions and bumped this bucket in between.
      // Force the next read to revalidate once instead of trusting it.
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
    const results = await this.redisClient
      .pipeline()
      .hmgetBuffer(keyName, "data", "fmt", "gen", "until", "w")
      .hgetall(this.#getGenerationsKey())
      .exec()

    const failed = results?.find(([error]) => error)
    if (failed) {
      throw failed[0]
    }

    const [data, format, entryGeneration, freshUntil, entryWriteNonce] =
      results![0][1] as (Buffer | null)[]
    const currentGenerations =
      (results![1][1] as Record<string, string> | null) ?? {}

    if (!data || format?.toString("utf8") !== ENTRY_FORMAT) {
      return null
    }

    // An empty generation marks an entry without tags, which nothing
    // invalidates. Otherwise the tag check can be skipped while every bucket
    // this entry depends on still matches `{prefix}gens` and none of its tag
    // version keys can have expired yet.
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
      const [tags, versions, options] = await this.redisClient.hmget(
        keyName,
        "tags",
        "versions",
        "options"
      )
      const [isCurrent] = await this.#areCurrent([
        this.#parseMetadata(ENTRY_FORMAT, tags, versions, options),
      ])

      if (!isCurrent) {
        this.#discardEntries([keyName])
        return null
      }

      // Its tag versions were current after `{prefix}gens` was read, so the
      // entry is valid at those bucket generations and later reads can skip
      // the check. Skip the write if every bucket already matched (i.e.
      // revalidation ran only because `until` passed) or if any bucket is
      // missing from `{prefix}gens`.
      const writeNonce = entryWriteNonce?.toString("utf8") ?? null
      if (recordedMap && !bucketsMatch && writeNonce) {
        const buckets = Object.keys(recordedMap)
        if (buckets.every((bucket) => currentGenerations[bucket] !== undefined)) {
          const nextMap: Record<string, string> = {}
          buckets.forEach((bucket) => {
            nextMap[bucket] = currentGenerations[bucket]
          })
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
        metadataPipeline.hmget(keyName, "fmt", "tags", "versions", "options")
      })
      const metadataResults = (await metadataPipeline.exec()) ?? []

      const candidates: { keyName: string; metadata: EntryMetadata }[] = []

      keyNames.forEach((keyName, index) => {
        const [error, fields] = metadataResults[index] ?? []
        if (error || !fields) {
          return
        }

        const [format, entryTags, versions, options] = fields as (
          string | null
        )[]
        const metadata = this.#parseMetadata(
          format,
          entryTags,
          versions,
          options
        )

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
        options:
          options && Object.keys(options).length ? JSON.stringify(options) : "",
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
          versionKeys.push(this.#getAutoVersionKey(hashedTag))
          keyBuckets.push(bucket)
          if (!options) {
            versionKeys.push(this.#getManualVersionKey(hashedTag))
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
}
