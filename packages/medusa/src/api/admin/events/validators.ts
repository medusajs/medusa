import { z } from "@medusajs/framework/zod"
import { createFindParams } from "../../utils/validators"

const stringOrArray = z.union([z.string(), z.array(z.string())])

const date = z.string().datetime({ offset: true })

const dateRange = z
  .object({
    $gt: date.optional(),
    $gte: date.optional(),
    $lt: date.optional(),
    $lte: date.optional(),
  })
  .strict()
  .optional()

const failedEventFilters = z.object({
  id: stringOrArray.optional(),
  name: stringOrArray.optional(),
  subscriber_id: stringOrArray.optional(),
  failed_at: dateRange,
})

// The most the event bus returns at once.
const MAX_LIMIT = 500

const paginationParams = createFindParams({ offset: 0, limit: 20 })
  .pick({ offset: true })
  .merge(
    z.object({
      limit: z.coerce.number().int().min(0).max(MAX_LIMIT).default(20),
    })
  )

export type AdminGetFailedEventsParamsType = z.infer<
  typeof AdminGetFailedEventsParams
>
export const AdminGetFailedEventsParams = paginationParams
  .merge(failedEventFilters)
  .merge(
    z.object({
      order: z
        .enum(["failed_at", "-failed_at"])
        .optional()
        .default("-failed_at"),
    })
  )

export type AdminGetDeliveredEventsParamsType = z.infer<
  typeof AdminGetDeliveredEventsParams
>
export const AdminGetDeliveredEventsParams = paginationParams.merge(
  z.object({
    id: stringOrArray.optional(),
    name: stringOrArray.optional(),
    subscriber_id: stringOrArray.optional(),
    delivered_at: dateRange,
    order: z
      .enum(["delivered_at", "-delivered_at"])
      .optional()
      .default("-delivered_at"),
  })
)

const state = z.enum([
  "delivering",
  "ready",
  "retrying",
  "scheduled",
  "blocked",
  "held",
])

export type AdminGetQueuedEventsParamsType = z.infer<
  typeof AdminGetQueuedEventsParams
>
export const AdminGetQueuedEventsParams = paginationParams.merge(
  z.object({
    name: stringOrArray.optional(),
    state: z.union([state, z.array(state)]).optional(),
    ordering_key: stringOrArray.optional(),
  })
)

const isFiltering = (value: unknown) => {
  if (typeof value === "object" && value !== null) {
    return Object.values(value).some((item) => item !== undefined)
  }
  return value !== undefined
}

export type AdminRetryFailedEventsType = z.infer<typeof AdminRetryFailedEvents>
export const AdminRetryFailedEvents = z.union([
  z
    .object({
      filters: failedEventFilters
        .strict()
        .refine(
          (filters) => Object.values(filters).some(isFiltering),
          "Pass at least one filter, or `all` to select every failed event"
        ),
    })
    .strict(),
  z.object({ all: z.literal(true) }).strict(),
])

export type AdminDiscardFailedEventsType = z.infer<
  typeof AdminDiscardFailedEvents
>
export const AdminDiscardFailedEvents = z
  .object({ ids: z.array(z.string()).min(1).max(500) })
  .strict()
