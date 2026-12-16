import { JournalEntry, JournalPhase } from "./journal"

/**
 * Journal entries of a step in one phase (`invoke` by default).
 */
export function entriesOf(
  journal: JournalEntry[],
  step: string,
  phase: JournalPhase = "invoke"
) {
  return journal.filter((entry) => entry.step === step && entry.phase === phase)
}

/**
 * The nodes that journaled a step in a phase, in order.
 */
export function nodesOf(
  journal: JournalEntry[],
  step: string,
  phase: JournalPhase = "invoke"
) {
  return entriesOf(journal, step, phase).map((entry) => entry.node)
}

/**
 * The steps in the order their phase was first journaled.
 */
export function orderOf(
  journal: JournalEntry[],
  phase: JournalPhase,
  steps: string[]
) {
  return journal
    .filter((entry) => entry.phase === phase && steps.includes(entry.step!))
    .map((entry) => entry.step!)
    .filter((step, index, all) => all.indexOf(step) === index)
}

export const isWorker = (node: string) => node.startsWith("worker")
export const isServer = (node: string) => node.startsWith("server")
