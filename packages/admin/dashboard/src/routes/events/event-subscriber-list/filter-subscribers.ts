import { HttpTypes } from "@medusajs/types"

/**
 * The subscribers whose ID, events or source contain the text.
 */
export const filterSubscribers = (
  subscribers: HttpTypes.AdminEventSubscriber[],
  text?: string
) => {
  const query = text?.trim().toLowerCase()
  if (!query) {
    return subscribers
  }
  return subscribers.filter(({ id, events, source }) =>
    [id, source, ...events].some((value) =>
      value?.toLowerCase().includes(query)
    )
  )
}
