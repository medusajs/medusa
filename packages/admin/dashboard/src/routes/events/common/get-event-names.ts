import { HttpTypes } from "@medusajs/types"

/**
 * The names of the events that the subscribers listen to, sorted.
 */
export const getEventNames = (
  subscribers: HttpTypes.AdminEventSubscriber[] = []
) =>
  [...new Set(subscribers.flatMap(({ events }) => events))]
    .filter((name) => name !== "*")
    .sort()
