import { AuthenticatedMedusaRequest, hasPermission } from "@medusajs/framework"
import {
  EventBusTypes,
  HttpTypes,
  IEventBusModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  MedusaError,
  Modules,
  PolicyOperation,
} from "@medusajs/framework/utils"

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

/**
 * Failed or delivered events for the user of the request. A stack trace can
 * hold values of the payload, such as a query's parameters, so it needs the
 * same permission.
 */
export async function hideStacks<
  T extends { errors: EventBusTypes.EventSubscriberErrorDTO[] },
>(
  req: Pick<AuthenticatedMedusaRequest, "rbac_context" | "scope">,
  events: T[]
): Promise<T[]> {
  const canReadPayload = await hasPermission({
    roles: req.rbac_context?.role_ids ?? [],
    actions: { resource: "event_payload", operation: PolicyOperation.read },
    container: req.scope,
  })
  if (canReadPayload) {
    return events
  }
  return events.map((event) => ({
    ...event,
    errors: event.errors.map((error) => ({ ...error, stack: null })),
  }))
}

export const toRetryFilters = (
  body: HttpTypes.AdminRetryFailedEvents
): EventBusTypes.FilterableFailedEventProps => {
  return "filters" in body ? body.filters : {}
}

/**
 * What became of each subscriber of a failed event: those that succeeded, those
 * that failed, and those registered that did neither. An attempt that recorded
 * errors ran every subscriber registered then, so any other was added since.
 */
export function getFailedEventSubscribers(
  event: EventBusTypes.FailedEventDTO,
  registered: EventBusTypes.EventSubscriberDTO[]
): HttpTypes.AdminFailedEventSubscriber[] {
  const { queued, describe, succeeded } = subscribersOf(event, registered)
  const failed = event.errors.map(({ subscriber_id }) => subscriber_id)
  const finished = [...failed, ...succeeded]

  return [
    ...event.errors.map(({ subscriber_id, message, stack }) => ({
      ...describe(subscriber_id),
      status: "failed" as const,
      error: { message, stack },
    })),
    ...queued
      .filter(({ id }) => !takeId(finished, id))
      .map(({ id }) => ({
        ...describe(id),
        status: event.errors.length
          ? ("not_run" as const)
          : ("unfinished" as const),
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
 * What became of each subscriber of a delivered event. One that failed isn't
 * among those that succeeded when it was no longer registered at the next
 * attempt.
 */
export function getDeliveredEventSubscribers(
  event: EventBusTypes.DeliveredEventDTO,
  registered: EventBusTypes.EventSubscriberDTO[]
): HttpTypes.AdminDeliveredEventSubscriber[] {
  const { queued, describe, succeeded } = subscribersOf(event, registered)
  const errors = [...event.errors]
  const recovered = succeeded.map((id) => {
    const index = errors.findIndex(({ subscriber_id }) => subscriber_id === id)
    const [error] = index === -1 ? [] : errors.splice(index, 1)
    return {
      ...describe(id),
      status: "succeeded" as const,
      error: error ? { message: error.message, stack: error.stack } : null,
    }
  })
  const finished = [
    ...succeeded,
    ...errors.map(({ subscriber_id }) => subscriber_id),
  ]

  return [
    ...errors.map(({ subscriber_id, message, stack }) => ({
      ...describe(subscriber_id),
      status: "failed" as const,
      error: { message, stack },
    })),
    ...recovered,
    ...queued
      .filter(({ id }) => !takeId(finished, id))
      .map(({ id }) => ({
        ...describe(id),
        status: "not_run" as const,
        error: null,
      })),
  ]
}

function subscribersOf(
  event: Pick<
    EventBusTypes.FailedEventDTO,
    "name" | "completed_subscriber_ids"
  >,
  registered: EventBusTypes.EventSubscriberDTO[]
) {
  const queued = registered.filter(
    ({ events, in_process }) =>
      !in_process && (events.includes(event.name) || events.includes("*"))
  )
  return {
    queued,
    describe: (id: string | null) => {
      const subscriber = queued.find((candidate) => candidate.id === id)
      return {
        id,
        registered: !!subscriber,
        source: subscriber?.source ?? null,
      }
    },
    // A generated ID differs on every instance, so it says nothing to people.
    succeeded: event.completed_subscriber_ids.map((id) => {
      return isGeneratedId(id, event.name) ? null : id
    }),
  }
}

/**
 * Removes the ID once, since several subscribers can have none (`null`).
 * Returns whether it was there.
 */
function takeId(ids: (string | null)[], id: string | null) {
  const index = ids.indexOf(id)
  if (index !== -1) {
    ids.splice(index, 1)
  }
  return index !== -1
}

/**
 * Whether the event bus generated the ID, for a subscriber without one: the
 * event it was registered for and a ULID.
 */
const isGeneratedId = (id: string, eventName: string) =>
  [eventName, "*"].some(
    (name) =>
      id.startsWith(`${name}-`) &&
      /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id.slice(name.length + 1))
  )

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

/**
 * By ID, with those registered without one last.
 */
function compareIds(a: string | null, b: string | null) {
  if (a === null || b === null) {
    return Number(a === null) - Number(b === null)
  }
  return a.localeCompare(b)
}
