import type {
  Notifier as QueueNotifier,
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
 * Carries wake-ups and run events between instances. Messages may be lost;
 * nothing depends on them for correctness, only for latency. A wake asks one
 * worker to look for due work. Events are `runFinished` and `stepWaiting`.
 */
export type Notifier = QueueNotifier<RunEventMessage>
