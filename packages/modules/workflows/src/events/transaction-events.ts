import type { CompiledWorkflow, RunEvent } from "@medusajs/workflow-engine"
import { toLegacyRunState } from "../adapters/state"
import {
  ExecutionStepView,
  runDefinition,
  toTransactionStep,
  TransactionView,
} from "../adapters/transaction-view"

export type TransactionEventName =
  | "onBegin"
  | "onResume"
  | "onCompensateBegin"
  | "onFinish"
  | "onTimeout"
  | "onStepBegin"
  | "onStepSuccess"
  | "onStepFailure"
  | "onStepAwaiting"
  | "onStepSkipped"
  | "onCompensateStepSuccess"
  | "onCompensateStepFailure"

const EVENT_NAMES: Partial<Record<RunEvent["name"], TransactionEventName>> = {
  runStarted: "onBegin",
  runResumed: "onResume",
  compensationStarted: "onCompensateBegin",
  runFinished: "onFinish",
  runTimedOut: "onTimeout",
  stepStarted: "onStepBegin",
  stepSucceeded: "onStepSuccess",
  stepFailed: "onStepFailure",
  stepWaiting: "onStepAwaiting",
  stepSkipped: "onStepSkipped",
  stepCompensated: "onCompensateStepSuccess",
  stepCompensationFailed: "onCompensateStepFailure",
}

export function toTransactionEventName(
  name: RunEvent["name"]
): TransactionEventName | undefined {
  return EVENT_NAMES[name]
}

export type TransactionEvent = {
  eventType: TransactionEventName
  workflowId: string
  transactionId: string
  step?: ExecutionStepView
  response?: unknown
  result?: unknown
  errors?: unknown[]
  state?: string
}

/**
 * The payload `subscribe` listeners and run `events` callbacks receive.
 */
export function toTransactionEvent(
  event: RunEvent,
  compiled?: CompiledWorkflow
):
  | {
      name: TransactionEventName
      payload: TransactionEvent
      transaction?: TransactionView
    }
  | undefined {
  const name = toTransactionEventName(event.name)
  if (!name) {
    return undefined
  }

  const snapshot = event.snapshot?.()
  const transaction = snapshot
    ? new TransactionView(snapshot, [], compiled)
    : undefined
  const stepRecord = event.stepId
    ? snapshot?.steps?.find((step) => step.stepId === event.stepId)
    : undefined

  const payload: TransactionEvent = {
    eventType: name,
    workflowId: event.workflowId,
    transactionId: event.transactionId,
    state: toLegacyRunState(event.status),
  }

  if (stepRecord) {
    payload.step = toTransactionStep(
      stepRecord,
      runDefinition(snapshot!, compiled)
    )
  }
  if (name === "onStepSuccess") {
    payload.response = event.output
  }
  if (name === "onStepFailure" || name === "onCompensateStepFailure") {
    const action = name === "onStepFailure" ? "invoke" : "compensate"
    payload.errors = (transaction?.getStoredErrors(action) ?? []).filter(
      (error) => error.action === event.stepId
    )
  }
  if (name === "onFinish") {
    payload.result = event.result
    payload.errors = transaction?.getStoredErrors() ?? []
  }

  return { name, payload, transaction }
}
