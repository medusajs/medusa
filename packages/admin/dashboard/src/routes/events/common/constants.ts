import { HttpTypes } from "@medusajs/types"

export const EVENTS_PAGE_SIZE = 20

export const EVENTS_PATH = "/settings/events"

export const EVENTS_GUIDE_URL =
  "https://docs.medusajs.com/resources/infrastructure-modules/event"

export const QUEUED_EVENT_STATES: HttpTypes.AdminQueuedEventState[] = [
  "delivering",
  "queued",
  "retrying",
  "scheduled",
  "blocked",
  "held",
]
