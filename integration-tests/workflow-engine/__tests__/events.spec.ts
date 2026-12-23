import { WF } from "../fixtures/names"
import { useCluster } from "../harness/cluster"
import { PublishedEvent } from "../harness/journal"
import { holds, waitFor } from "../harness/wait"

/**
 * Grouped events: staged with the run that emits them and published through
 * the event bus once the root run succeeds, at least once, and never for
 * failed attempts or failed runs.
 */
describe("grouped events", () => {
  const cluster = useCluster({
    label: "events",
    nodes: [
      { name: "server-1", mode: "server" },
      { name: "worker-1", mode: "worker" },
      { name: "worker-2", mode: "worker" },
    ],
  })

  const emitAll = {
    "events-e1": { emit: true },
    "events-e2": { emit: true },
    "events-e3": { emit: true },
  }

  const eventsOf = async (tx: string): Promise<PublishedEvent[]> =>
    (await cluster().events()).filter(
      (event) => event.name === "e2e.step" && event.data?.transactionId === tx
    )

  const published = (events: PublishedEvent[]) =>
    events.map((event) => `${event.data.step}#${event.data.attempt}`).sort()

  it("publishes a run's events once it succeeds, and not before", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").start(WF.events, tx, {
      script: { ...emitAll, "events-e3": { emit: true, gate: "publish" } },
    })
    await c.waitForJournal({ transactionId: tx, step: "events-e3", phase: "reached" })
    await holds("no event to be published yet", () => eventsOf(tx), (e) => !e.length, {
      forMs: 1_000,
    })

    await c.openGate("publish")
    await c.waitForRun(tx, "succeeded")
    const events = await waitFor(
      "the run's events",
      () => eventsOf(tx),
      (e) => e.length >= 3
    )
    expect(published(events)).toEqual(["events-e1#1", "events-e2#1", "events-e3#1"])
    await c.assertInvariants()
  })

  it("never publishes the events of a run that failed", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.events, tx, {
      script: { ...emitAll, "events-e3": { emit: true, permanent: true } },
    })

    await c.waitForRun(tx, "compensated")
    await holds("no event to be published", () => eventsOf(tx), (e) => !e.length, {
      forMs: 1_500,
    })
    await c.assertInvariants()
  })

  it("drops the events of failed attempts and publishes those of the one that succeeded", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.events, tx, {
      script: {
        "events-e1": { emit: true, failTimes: 1 },
        "events-e2": { emit: true, failTimes: 1 },
        "events-e3": { emit: true },
      },
    })

    await c.waitForRun(tx, "succeeded")
    const events = await waitFor("the run's events", () => eventsOf(tx), (e) => e.length >= 3)
    await holds("no more events", () => eventsOf(tx), (e) => e.length === 3, {
      forMs: 1_000,
    })
    expect(published(events)).toEqual(["events-e1#2", "events-e2#2", "events-e3#1"])
    await c.assertInvariants()
  })

  it("drops the events of a background attempt whose worker crashed after emitting", async () => {
    const c = cluster()
    const tx = c.tx()
    await c.node("server-1").run(WF.events, tx, {
      script: { ...emitAll, "events-e2": { emit: true, exit: true, attempt: 1 } },
    })

    // The crashed worker may still hold the claim on the run's resume timer,
    // for the 30s CLAIM_MS, when its step is recovered.
    await c.waitForRun(tx, "succeeded", 60_000)
    const events = await waitFor("the run's events", () => eventsOf(tx), (e) => e.length >= 3)
    expect(published(events).filter((e) => e.startsWith("events-e2"))).not.toContain(
      "events-e2#1"
    )
    expect(published(events)).toContain("events-e1#1")
    expect(published(events)).toContain("events-e3#1")
    await c.assertInvariants()
  })

  it("publishes a run's events even when the node that finished it died before publishing", async () => {
    const c = cluster()
    const tx = c.tx()
    for (const worker of ["worker-1", "worker-2"]) {
      await c.node(worker).addFault({
        method: "commit",
        action: "exit-after",
        match: { transactionId: tx, finished: true },
      })
    }
    await c.node("server-1").run(WF.events, tx, { script: emitAll })

    const run = await c.waitForRun(tx, "succeeded", 30_000)
    const crashed = (await c.journal()).find(
      (entry) => entry.phase === "exit" && entry.runId === run.id
    )
    expect(crashed).toBeDefined()
    // The crashed node claimed the group in its final commit; the claim
    // lasts 30s (the outbox's CLAIM_MS) before the reaper republishes it.
    const events = await waitFor(
      "the events, republished by another node",
      () => eventsOf(tx),
      (e) => e.length >= 3,
      { timeoutMs: 60_000 }
    )
    expect(new Set(published(events))).toEqual(
      new Set(["events-e1#1", "events-e2#1", "events-e3#1"])
    )
    expect(events.every((event) => event.node !== crashed!.node)).toBe(true)
    await c.assertInvariants()
  })
})
