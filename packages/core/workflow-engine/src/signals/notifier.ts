import { RunEventName } from "../events/emitter"

export type NotifierMessage =
  | { type: "wake"; origin: string; forwarded?: boolean }
  | {
      type: "event"
      origin: string
      name: RunEventName
      runId: string
      workflowId: string
      transactionId: string
      status: string
      stepId?: string
    }

export interface NotifierSubscribeOptions {
  /**
   * When false, wake messages are not delivered. Servers set this so only
   * workers compete to claim work.
   */
  wake?: boolean
}

/**
 * Carries wake-ups and run events between instances. Messages may be lost;
 * nothing depends on them for correctness, only for latency. A wake asks one
 * worker to look for due work. Events are `runFinished` and `stepWaiting`.
 */
export interface Notifier {
  publish(message: NotifierMessage): Promise<void>
  subscribe(
    listener: (message: NotifierMessage) => void,
    options?: NotifierSubscribeOptions
  ): Promise<() => Promise<void> | void>
  /**
   * Returns true when this instance should act on a wake. The same owner
   * refreshing its claim also returns true.
   */
  claimWake(owner: string, ttlMs: number): Promise<boolean>
  /** Drops a claim held by `owner`, so another instance can take the wake. */
  releaseWake(owner: string): Promise<void>
  /**
   * Whether messages currently get through. Notifiers that cannot tell leave
   * it out and count as connected.
   */
  connected?(): boolean
  /**
   * Calls `listener` whenever `connected()` changes. Returns a function that
   * stops it.
   */
  onConnectionChange?(listener: (connected: boolean) => void): () => void
}
