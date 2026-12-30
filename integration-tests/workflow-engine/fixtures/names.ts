/**
 * Fixture workflow ids, importable by the controller without loading the SDK.
 * Step ids are `<prefix>-<step>`, as the fixtures name them.
 */
export const WF = {
  linear: "e2e_linear",
  fanout: "e2e_fanout",
  nested: "e2e_nested",
  child: "e2e_child",
  grandchild: "e2e_grandchild",
  async: "e2e_async",
  background: "e2e_background",
  retry: "e2e_retry",
  manualRetry: "e2e_manual_retry",
  stepTimeout: "e2e_step_timeout",
  asyncTimeout: "e2e_async_timeout",
  runTimeout: "e2e_run_timeout",
  continueOnFailure: "e2e_continue",
  skipOnFailure: "e2e_skip",
  events: "e2e_events",
  complex: "e2e_complex",
  summary: "e2e_summary",
  scheduledInterval: "e2e_scheduled_interval",
  scheduledForbid: "e2e_scheduled_forbid",
} as const

/**
 * Fixture sets a node can register (`FIXTURES`):
 * - `base`: every workflow but the scheduled ones.
 * - `scheduled`: `base` plus the scheduled workflows.
 * - `v2`: `base` with `e2e_linear` changed to a new definition (one more
 *   step), as after a deploy.
 * - `without-linear`: `base` without `e2e_linear`, as an instance that never
 *   had it.
 */
export type FixtureSet = "base" | "scheduled" | "v2" | "without-linear"
