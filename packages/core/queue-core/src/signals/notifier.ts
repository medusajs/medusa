/**
 * Asks one instance to look for due work. `queue` names the queue the work is
 * in; without it, the wake is for the default queue.
 */
export type WakeMessage = {
  type: "wake"
  origin: string
  forwarded?: boolean
  queue?: string
}

export interface NotifierSubscribeOptions {
  /**
   * When false, wake messages are not delivered. Servers set this so only
   * workers compete to claim work.
   */
  wake?: boolean
  /**
   * The queue whose wakes are delivered. Without it, the default queue's.
   */
  queue?: string
  /**
   * When false, event messages are not delivered, for a consumer that only
   * acts on wakes.
   */
  events?: boolean
}

/**
 * Carries wake-ups and events between instances. Messages may be lost;
 * nothing depends on them for correctness, only for latency. A wake asks one
 * worker to look for due work in its queue. `Event` is the shape of the other
 * messages, which every subscriber receives.
 */
export interface Notifier<Event extends { type: string } = never> {
  publish(message: WakeMessage | Event): Promise<void>
  subscribe(
    listener: (message: WakeMessage | Event) => void,
    options?: NotifierSubscribeOptions
  ): Promise<() => Promise<void> | void>
  /**
   * Returns true when this instance should act on a wake of `queue` (the
   * default queue without it). The same owner refreshing its claim also
   * returns true.
   */
  claimWake(owner: string, ttlMs: number, queue?: string): Promise<boolean>
  /** Drops a claim held by `owner`, so another instance can take the wake. */
  releaseWake(owner: string, queue?: string): Promise<void>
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
