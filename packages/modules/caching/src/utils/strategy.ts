import type {
  Event,
  ICachingModuleService,
  ICachingStrategy,
  ModuleJoinerConfig,
} from "@medusajs/framework/types"
import {
  FeatureFlag,
  type GraphQLSchema,
  Modules,
  toCamelCase,
  upperCaseFirst,
} from "@medusajs/framework/utils"
import { type CachingModuleService } from "@services"
import type { InjectedDependencies } from "@types"
import stringify from "fast-json-stable-stringify"
import {
  CacheInvalidationParser,
  EntityReference,
  InvalidationOperation,
} from "./parser"

// Keeps each clear's Lua script on the Redis provider short.
const MAX_TAGS_PER_CLEAR = 1000

export class DefaultCacheStrategy implements ICachingStrategy {
  #cacheInvalidationParser: CacheInvalidationParser
  #cacheModule: ICachingModuleService
  #container: InjectedDependencies
  #hasher: (data: string) => string
  #pendingTags = new Set<string>()
  #pendingFlush?: Promise<void>
  #lastFlush: Promise<void> = Promise.resolve()
  #runningInvalidations = new Set<Promise<void>>()

  constructor(
    container: InjectedDependencies,
    cacheModule: CachingModuleService
  ) {
    this.#cacheModule = cacheModule
    this.#container = container
    this.#hasher = container.hasher
  }

  objectHash(input: any): string {
    const str = stringify(input)
    return this.#hasher(str)
  }

  async onApplicationStart(
    schema: GraphQLSchema,
    joinerConfigs: ModuleJoinerConfig[]
  ) {
    this.#cacheInvalidationParser = new CacheInvalidationParser(
      schema,
      joinerConfigs
    )

    if (!FeatureFlag.isFeatureEnabled("caching")) {
      return
    }

    const eventBus = this.#container[Modules.EVENT_BUS]

    const handleEvent = async (data: Event) => {
      const invalidation = this.#invalidate(data)
      this.#runningInvalidations.add(invalidation)
      try {
        await invalidation
      } finally {
        this.#runningInvalidations.delete(invalidation)
      }
    }

    // Invalidation runs on the emitting instance, so events nothing else
    // subscribes to never reach the event bus's queue.
    eventBus.subscribe("*", handleEvent, { inProcess: true })
  }

  async onApplicationShutdown() {
    while (this.#runningInvalidations.size) {
      await Promise.allSettled(this.#runningInvalidations)
    }
  }

  async #invalidate(data: Event) {
    const eventName = data.name
    const operation = eventName.split(".").pop() as InvalidationOperation
    const entityType = eventName.split(".").slice(-2).shift()!

    const eventData = data.data as
      { id: string | string[] } | { id: string | string[] }[]

    const normalizedEventData = Array.isArray(eventData)
      ? eventData
      : [eventData]

    const tags: string[] = []
    for (const item of normalizedEventData) {
      const ids = Array.isArray(item.id) ? item.id : [item.id]

      for (const id of ids) {
        const entityReference: EntityReference = {
          type: upperCaseFirst(toCamelCase(entityType)),
          id,
        }

        const tags_ = await this.computeTags(item, {
          entities: [entityReference],
          operation,
        })
        tags.push(...tags_)
      }
    }

    await this.#queueInvalidation(tags)
  }

  /**
   * Adds the tags to the next clear and resolves once it has run. The clear
   * starts as soon as the previous one is done, so a read that follows a write
   * on this instance doesn't see the stale entry, while the events handled
   * meanwhile (e.g. the rest of a group release) share a single clear.
   */
  #queueInvalidation(tags: string[]): Promise<void> {
    tags.forEach((tag) => this.#pendingTags.add(tag))

    if (!this.#pendingFlush) {
      this.#pendingFlush = this.#lastFlush.then(() => this.#flush())
      this.#lastFlush = this.#pendingFlush
    }

    return this.#pendingFlush
  }

  async #flush() {
    const tags = [...this.#pendingTags]
    this.#pendingTags.clear()
    this.#pendingFlush = undefined

    for (let i = 0; i < tags.length; i += MAX_TAGS_PER_CLEAR) {
      try {
        await this.#cacheModule.clear({
          tags: tags.slice(i, i + MAX_TAGS_PER_CLEAR),
          options: { autoInvalidate: true },
        })
      } catch (error) {
        // Logged once for the batch instead of once per event.
        const logger = this.#container.logger ?? console
        logger.error(`Failed to invalidate cache tags: ${error?.message}`)
      }
    }
  }

  async computeKey(input: object) {
    return this.objectHash(input)
  }

  async computeTags(
    input: object,
    options?: {
      entities?: EntityReference[]
      operation?: InvalidationOperation
    }
  ): Promise<string[]> {
    // Parse the input object to identify entities
    const entities_ =
      options?.entities ||
      this.#cacheInvalidationParser.parseObjectForEntities(input)

    if (entities_.length === 0) {
      return []
    }

    // Build invalidation events to get comprehensive cache keys
    const events = this.#cacheInvalidationParser.buildInvalidationEvents(
      entities_,
      options?.operation
    )

    // Collect all unique cache keys from all events as tags
    const tags = new Set<string>()

    events.forEach((event) => {
      event.cacheKeys.forEach((key) => tags.add(key))
    })

    return Array.from(tags)
  }
}
