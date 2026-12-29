import { FetchError } from "@medusajs/js-sdk"
import { HttpTypes } from "@medusajs/types"
import {
  QueryKey,
  UseMutationOptions,
  UseQueryOptions,
  useMutation,
  useQuery,
} from "@tanstack/react-query"

import { sdk } from "../../lib/client"
import { queryClient } from "../../lib/query-client"
import { queryKeysFactory } from "../../lib/query-key-factory"

const EVENTS_QUERY_KEY = "events" as const
export const eventsQueryKeys = {
  ...queryKeysFactory(EVENTS_QUERY_KEY),
  summary: () => [EVENTS_QUERY_KEY, "summary"] as const,
  queue: (query?: HttpTypes.AdminQueuedEventListParams) =>
    [EVENTS_QUERY_KEY, "queue", query] as const,
  delivered: (query?: HttpTypes.AdminDeliveredEventListParams) =>
    [EVENTS_QUERY_KEY, "delivered", query] as const,
  deliveredDetail: (id: string) =>
    [EVENTS_QUERY_KEY, "delivered_detail", id] as const,
  subscribers: () => [EVENTS_QUERY_KEY, "subscribers"] as const,
  retryPreview: (body: HttpTypes.AdminRetryFailedEvents) =>
    [EVENTS_QUERY_KEY, "retry_preview", body] as const,
}

// Events move on by themselves, so what was loaded is never fresh.
const staleTime = 0

type EventQueryOptions<TData> = Omit<
  UseQueryOptions<TData, FetchError, TData, QueryKey>,
  "queryKey" | "queryFn"
>

export const useEventSummary = (
  options?: EventQueryOptions<HttpTypes.AdminEventSummaryResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.retrieveSummary(),
    queryKey: eventsQueryKeys.summary(),
    staleTime,
    ...options,
  })

  return { ...data, ...rest }
}

export const useFailedEvents = (
  query?: HttpTypes.AdminFailedEventListParams,
  options?: EventQueryOptions<HttpTypes.AdminFailedEventListResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.listFailed(query),
    queryKey: eventsQueryKeys.list(query),
    staleTime,
    ...options,
  })

  return { ...data, ...rest }
}

export const useFailedEvent = (
  id: string,
  options?: EventQueryOptions<HttpTypes.AdminFailedEventResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.retrieveFailed(id),
    queryKey: eventsQueryKeys.detail(id),
    ...options,
  })

  return { ...data, ...rest }
}

export const useQueuedEvents = (
  query?: HttpTypes.AdminQueuedEventListParams,
  options?: EventQueryOptions<HttpTypes.AdminQueuedEventListResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.listQueued(query),
    queryKey: eventsQueryKeys.queue(query),
    staleTime,
    ...options,
  })

  return { ...data, ...rest }
}

export const useDeliveredEvents = (
  query?: HttpTypes.AdminDeliveredEventListParams,
  options?: EventQueryOptions<HttpTypes.AdminDeliveredEventListResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.listDelivered(query),
    queryKey: eventsQueryKeys.delivered(query),
    staleTime,
    ...options,
  })

  return { ...data, ...rest }
}

export const useDeliveredEvent = (
  id: string,
  options?: EventQueryOptions<HttpTypes.AdminDeliveredEventResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.retrieveDelivered(id),
    queryKey: eventsQueryKeys.deliveredDetail(id),
    ...options,
  })

  return { ...data, ...rest }
}

export const useEventSubscribers = (
  options?: EventQueryOptions<HttpTypes.AdminEventSubscriberListResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.listSubscribers(),
    queryKey: eventsQueryKeys.subscribers(),
    staleTime,
    ...options,
  })

  return { ...data, ...rest }
}

export const useRetryFailedEventsPreview = (
  body: HttpTypes.AdminRetryFailedEvents,
  options?: EventQueryOptions<HttpTypes.AdminRetryFailedEventsPreviewResponse>
) => {
  const { data, ...rest } = useQuery({
    queryFn: () => sdk.admin.event.previewRetry(body),
    queryKey: eventsQueryKeys.retryPreview(body),
    staleTime,
    gcTime: 0,
    ...options,
  })

  return { ...data, ...rest }
}

/**
 * A mutation, so that the payload isn't kept in the query cache.
 */
export const useRevealEventPayload = (
  id: string,
  status: "failed" | "delivered",
  options?: UseMutationOptions<
    HttpTypes.AdminFailedEventPayloadResponse,
    FetchError,
    void
  >
) => {
  return useMutation({
    mutationFn: () => {
      return status === "delivered"
        ? sdk.admin.event.retrieveDeliveredPayload(id)
        : sdk.admin.event.retrieveFailedPayload(id)
    },
    ...options,
  })
}

export const useRetryFailedEvents = (
  options?: UseMutationOptions<
    HttpTypes.AdminRetryFailedEventsResponse,
    FetchError,
    HttpTypes.AdminRetryFailedEvents
  >
) => {
  return useMutation({
    mutationFn: (body) => sdk.admin.event.retry(body),
    ...options,
    // A request that failed, or timed out, may have retried some.
    onSettled: (data, error, variables, onMutateResult, context) => {
      invalidateEventLists()
      options?.onSettled?.(data, error, variables, onMutateResult, context)
    },
  })
}

export const useDiscardFailedEvents = (
  options?: UseMutationOptions<
    HttpTypes.AdminDiscardFailedEventsResponse,
    FetchError,
    string[]
  >
) => {
  return useMutation({
    mutationFn: (ids) => sdk.admin.event.discard({ ids }),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateEventLists()
      options?.onSuccess?.(data, variables, onMutateResult, context)
    },
  })
}

/**
 * All but the details: the event of the page on screen is gone once it's
 * retried or discarded, and reading it again would fail.
 */
const invalidateEventLists = () => {
  queryClient.removeQueries({
    queryKey: eventsQueryKeys.details(),
    type: "inactive",
  })
  return queryClient.invalidateQueries({
    queryKey: eventsQueryKeys.all,
    predicate: ({ queryKey }) => queryKey[1] !== "detail",
  })
}
