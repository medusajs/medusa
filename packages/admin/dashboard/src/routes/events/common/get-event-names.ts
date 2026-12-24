import { HttpTypes } from "@medusajs/types"

/**
 * The names of the events that the subscribers listen to, and of any others,
 * sorted.
 */
export const getEventNames = (
  subscribers: HttpTypes.AdminEventSubscriber[] = [],
  others: string[] = []
) =>
  [...new Set([...subscribers.flatMap(({ events }) => events), ...others])]
    .filter((name) => name !== "*")
    .sort()
