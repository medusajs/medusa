import type {
  Notifier as DispatcherNotifier,
  WakeMessage,
} from "@medusajs/utils/distributed-dispatcher"
import { RunEventName } from "../events/emitter"

export type { NotifierSubscribeOptions } from "@medusajs/utils/distributed-dispatcher"

/**
 * A run event relayed to other instances: `runFinished` and `stepWaiting`.
 */
export type RunEventMessage = {
  type: "event"
  origin: string
  name: RunEventName
  runId: string
  workflowId: string
  transactionId: string
  status: string
  stepId?: string
}

export type NotifierMessage = WakeMessage | RunEventMessage

/**
 * The distributed dispatcher's notifier, carrying run events.
 */
export type Notifier = DispatcherNotifier<RunEventMessage>
