# @medusajs/caching-redis

Caching Module provider backed by Redis (`ioredis`), with tag-based invalidation and gzip compression of large entries.

## Using this package

The Caching Module is behind the `caching` feature flag: set `MEDUSA_FF_CACHING=true`, then register it:

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@medusajs/medusa/caching",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/caching-redis",
            id: "caching-redis",
            // makes this the default caching provider
            is_default: true,
            options: {
              redisUrl: process.env.CACHE_REDIS_URL,
              redisOptions: {
                // ioredis options
              },
            },
          },
        ],
      },
    },
  ],
})
```

- Options (`RedisCacheModuleOptions` in `src/types/index.ts`): `redisUrl` (required), `redisOptions`, `ttl` (default `3600`), `prefix` (default `"mc:"`), `compressionThreshold` in bytes (default `2048`).
- `id` is what you pass as the provider when caching through Query, the Index Module, or `Modules.CACHING`; `id` is required (the Caching Module throws `No "id" provided for provider`).
- On Medusa Cloud, `defineConfig` registers this provider automatically when `CACHE_REDIS_URL` is set.
- Docs: https://docs.medusajs.com/resources/infrastructure-modules/caching/providers/redis.md
- Build a custom caching provider: https://docs.medusajs.com/resources/references/caching-module-provider.md

## Architecture

- `src/services/redis-cache.ts`: `RedisCachingProvider`, `static identifier = "cache-redis"` (not `caching-redis`). Plain class implementing the `ICachingProviderService` shape: `get({ key?, tags? })`, `set({ key, data, ttl?, tags?, options? })`, `clear({ key?, tags?, options? })`, `flush()`.
- `src/loaders/connection.ts` creates the ioredis client and registers `redisClient`, `prefix`, `logger` in the provider container (the provider's `shutdown()` disconnects it); `src/loaders/hash.ts` registers an `xxhash-wasm` `hasher` for tag keys.
- Each entry is a Redis hash at `{prefix}{key}` with `data`, `fmt` (`"2"`), `auto` (`"1"` / `"0"`), `tags` (JSON array of hashed tags), `versions` (the token each tag had when the entry was written), `gen` (JSON map of `{ bucket: token }` for the entry's tag scope buckets, `""` for entries without tags), `until` (epoch seconds until which it may skip the tag check) and `w` (a per-write random nonce).
- Tag invalidation uses version tokens, not an index of entries per tag. Each tag has a version key holding a random token: `{prefix}tv:{hash}`, checked by entries that auto-invalidate, and `{prefix}tvm:{hash}`, checked by entries saved with `autoInvalidate: false`. `clear({ tags })` runs the `rotateTagVersions` Lua script to atomically replace existing tokens (`tv:` only for strategy clears, both for explicit clears) and update the corresponding scope bucket(s) in `{prefix}gens`. `get({ key })` treats an entry as a miss when any recorded token differs. Outdated entries aren't deleted by the clear: they're removed when next read, or expire with their TTL.
- `{prefix}gens` is a Redis hash of at most 64 fixed generation buckets (`0..63`), keyed by hashing each tag's scope (prefix before `:`, e.g. `Product`, `Price`). `get({ key })` reads the entry and `{prefix}gens` in one round trip; if every bucket recorded on the entry still matches and `until` hasn't passed, it's served without reading its tag versions. Clearing one entity type only bumps its bucket, so unrelated entries stay on the fast path. Otherwise the read checks the tag versions with one MGET, and if still current (and a bucket changed) records the updated bucket map via the `recordEntryGeneration` Lua script (which checks the `w` write nonce so it skips deleted or overwritten entries).
- Version tokens are `{expiry}~{random}` (expiry in epoch seconds, `0` = none). `until` is the earliest tag key expiry minus 60s, so an entry stops skipping the check before one of its version keys can expire: a clear can't rotate a key that's gone, so it wouldn't change the generation.
- This keeps Redis commands per operation constant, whatever the number of tags: `get({ key })` is 2 (5-7 the first time after a same-scope clear), `set` is 4 (once version keys exist), a tag clear is 1 `EVALSHA` + 1 `SET XX` per tag + 1 `HSET` per rotated bucket. Entries computed from product lists carry hundreds of tags, and managed Redis (e.g. Upstash) throttles on commands per second and counts every command inside a Lua script.
- `get({ tags })` scans keys under `prefix` in batches (`SCAN`), skipping `tv:`, `tvm:`, and `gens` keys, so its cost grows with the cache size.
- Stored values carry a 1-byte header: `0` raw, `1` gzip (used when the payload exceeds `compressionThreshold`).

## Development

- `yarn build` (also runs `resolve:aliases` for `@types` path alias), `yarn test` (unit tests in `src/**/__tests__`, Redis is stubbed; they cover connection-error handling).
- `yarn test:integration` also runs `integration-tests/__tests__`, which need a real Redis at `localhost:6379`. `tag-versions.spec.ts` asserts the command count of `get`, `set` and `clear` with 1 and 600 tags and the bytes of a read (read from `INFO stats`), so run it without other clients on that Redis.

## Gotchas

- `ttl` is in seconds (it's passed to Redis `EXPIRE`), despite the "milliseconds" comment in the type.
- Passing ioredis options at the top level of `options` still works but is deprecated and logs a warning; use `redisOptions`.
- Connection errors are swallowed: `get` returns `null` and `set` is a no-op with a warning, so a down Redis degrades to cache misses rather than failing requests. A failed initial `ping` only logs a warning.
- `clear({ tags: ["*"] })` clears everything; with `options.autoInvalidate` set (strategy-driven clears), entries saved with `autoInvalidate: false` are kept.
- A missing version key never matches a stored token. Version keys expire after `max(ttl + 60, 7 days)` plus up to 24h of random jitter when created (no expiry for entries with `ttl: 0`) and after 7–8 days when rotated; once one expires, every entry using that tag becomes a miss. A version key evicted under memory pressure before it expires can leave entries that skip the check served until the generation changes or `until` passes, as evicting a tag set could with the earlier tag index.
- `set` transfers the entry's tag list and one MGET over its tag version keys (about 60KB for 600 tags), so writes on cache misses are heavier than reads.
- Entries written before the tag version format (no `fmt` field) are treated as misses. Their old `tag:*`/`tags:*` index keys expire on their own, or are removed by `flush()`.
- A tag clear between a request reading the database and `set()` storing the result still lets that result be cached, as with any cache-aside setup.
- `flush()` SCANs and deletes every key under `prefix`; use a distinct `prefix` if the Redis instance is shared.
