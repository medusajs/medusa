import {
  EventBusTypes,
  HttpTypes,
  IEventBusModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

export const HIDDEN_VALUE = "[hidden]"

// The IDs Medusa generates: a prefix and a ULID.
const GENERATED_ID = /^[a-z]+(_[a-z]+)*_[0-9A-HJKMNP-TV-Z]{26}$/

/**
 * Hides every value of an event's data but generated IDs, which don't tell
 * anything by themselves: events such as `auth.password_reset` hold a secret
 * token, and custom ones can hold anything.
 */
export function maskEventData(data: unknown): unknown {
  if (data === null || data === undefined || typeof data === "boolean") {
    return data ?? null
  }
  if (Array.isArray(data)) {
    return data.map(maskEventData)
  }
  if (typeof data === "object") {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, maskEventData(value)])
    )
  }
  return typeof data === "string" && GENERATED_ID.test(data)
    ? data
    : HIDDEN_VALUE
}

export const resolveEventBus = (scope: MedusaContainer) =>
  scope.resolve<IEventBusModuleService>(Modules.EVENT_BUS)

export const storesEvents = (
  eventBus: IEventBusModuleService
): eventBus is IEventBusModuleService & EventBusTypes.IEventBusStoredEvents =>
  typeof eventBus.retrieveQueueSummary === "function"

/**
 * The event bus in use, for routes that only work with one that stores events.
 */
export function resolveStoredEvents(scope: MedusaContainer) {
  const eventBus = resolveEventBus(scope)
  if (!storesEvents(eventBus)) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The event bus in use doesn't store events. Use the Postgres Event Module"
    )
  }
  return eventBus
}

export const toRetryFilters = (
  body: HttpTypes.AdminRetryFailedEvents
): EventBusTypes.FilterableFailedEventProps =>
  "filters" in body ? body.filters : {}

/**
 * What became of each subscriber of a failed event: those that succeeded, those
 * that failed, and those registered that did neither.
 */
export function getFailedEventSubscribers(
  event: EventBusTypes.FailedEventDTO,
  registered: EventBusTypes.EventSubscriberDTO[]
): HttpTypes.AdminFailedEventSubscriber[] {
  const queued = registered.filter(
    ({ events, in_process }) =>
      !in_process && (events.includes(event.name) || events.includes("*"))
  )
  const describe = (id: string | null) => {
    const subscriber = queued.find((candidate) => candidate.id === id)
    return {
      id,
      registered: !!subscriber,
      source: subscriber?.source ?? null,
    }
  }

  const succeeded = event.completed_subscriber_ids
  const failed = event.errors.map(({ subscriber_id }) => subscriber_id)

  return [
    ...event.errors.map(({ subscriber_id, message, stack }) => ({
      ...describe(subscriber_id),
      status: "failed" as const,
      error: { message, stack },
    })),
    ...queued
      .filter(
        ({ id }) =>
          !failed.includes(id) && !(id !== null && succeeded.includes(id))
      )
      .map(({ id }) => ({
        ...describe(id),
        status: "unfinished" as const,
        error: null,
      })),
    ...succeeded.map((id) => ({
      ...describe(id),
      status: "succeeded" as const,
      error: null,
    })),
  ]
}

/**
 * The registered subscribers with their failed events, followed by those that
 * failed events still name but are no longer registered.
 */
export function getEventSubscribers(
  registered: EventBusTypes.EventSubscriberDTO[],
  failedCounts: Record<string, number>
): HttpTypes.AdminEventSubscriber[] {
  const ids = new Set(registered.map(({ id }) => id))
  return [
    ...registered
      .map((subscriber) => ({
        ...subscriber,
        registered: true,
        failed_count:
          (!subscriber.in_process &&
            subscriber.id !== null &&
            failedCounts[subscriber.id]) ||
          0,
      }))
      .sort((a, b) => compareIds(a.id, b.id)),
    ...Object.entries(failedCounts)
      .filter(([id]) => !ids.has(id))
      .map(([id, failed_count]) => ({
        id,
        events: [],
        source: null,
        in_process: false,
        registered: false,
        failed_count,
      }))
      .sort((a, b) => compareIds(a.id, b.id)),
  ]
}

const compareIds = (a: string | null, b: string | null) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : a.localeCompare(b)
