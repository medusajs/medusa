# Workflow engine end-to-end tests

Tests the workflow engine as it runs in production: several Node processes boot the Workflow Engine Module (`@medusajs/workflows`) against one real Postgres database and one Redis, run SDK workflows (`createWorkflow` / `createStep`), and are killed, frozen, cut off from the network and shut down while they work. After every scenario a checker compares the engine's tables with a journal of what each step handler actually did, against the guarantees the engine documents.

The store-level suite stays in `packages/core/workflow-engine/integration-tests`; this one covers what only shows up across processes.

## Running

Needs Postgres and Redis, and built packages (`yarn build`).

```bash
yarn test:e2e:workflows                       # deterministic specs, from the repo root
yarn test:e2e:workflows:chaos                 # seeded chaos histories

cd integration-tests/workflow-engine
npx jest --forceExit __tests__/handover.spec.ts
npx jest --forceExit -t "rolling deploy"
E2E_CHAOS=1 E2E_CHAOS_SEEDS=7 npx jest --forceExit chaos   # replay one seed
```

| Variable | Default | |
| --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD` | `localhost`, `5432`, `postgres`, empty | Each spec file creates and drops its own database. |
| `REDIS_URL` | `redis://localhost:6379` | |
| `E2E_MAX_WORKERS` | `2` | Spec files run in parallel; each starts its own cluster. |
| `E2E_VERBOSE` | | Pipes node logs to the console. |
| `E2E_ARTIFACTS_DIR` | `.artifacts` | Where failing tests leave their artifacts. |
| `E2E_KEEP_DATABASES` | | Keeps the test databases after the run. |
| `E2E_CHAOS_SEEDS` | `1,2` | One chaos history per seed. |
| `E2E_CHAOS_DURATION_MS` | `45000` | How long faults are injected per seed, before settling. |

When a test fails, `.artifacts/<database>/<test>/` holds every engine table and the journal as JSON, plus each node's log. A failed chaos seed also writes `history.json`, the faults and actions in order.

CI runs the deterministic specs and two short chaos seeds on every PR (`workflow-engine-e2e` in `.github/workflows/action.yml`), and a nightly soak with random seeds (`.github/workflows/workflow-engine-soak.yml`).

## Architecture

- `harness/cluster.ts`: `Cluster` forks nodes (`harness/node.ts`) and drives them over IPC: start runs, complete async steps, cancel, retry, add store faults, kill (SIGKILL), freeze (SIGSTOP), terminate (SIGTERM, graceful) and restart them with other fixtures. `useCluster` starts one cluster per `describe`, and after each test releases blocked handlers, restores the network, and restarts any node that is dead, changed or poisoned (all of them after a failed test).
- `harness/node.ts`: a node is `MedusaApp` with the workflows module, a recording event bus, and the fixture workflows registered. Its database URL goes through the fault proxy; the journal uses a direct connection that is never faulted.
- `harness/proxy.ts`: an in-process TCP proxy. One for Postgres, shared by every node so the module's Redis channel (derived from the database URL) is the same, telling nodes apart by the `application_name` in the Postgres startup message; one for Redis per node. Faults: cut (reset connections), blackhole (swallow traffic), latency.
- `harness/faults.ts`: store faults installed in each node by patching `PostgresStore`: throw, throw after the write, exit before or after it, delay or hang, matched by transaction, step or status.
- `harness/runtime.ts`, `fixtures/`: every step is a scripted step. A test passes a script per step (fail N times, fail always or permanently, sleep, wait on a gate, emit an event, exit the process, only on some node or attempt), and every invoke and compensation is journaled with its node and attempt in `e2e_journal`.
- `harness/invariants.ts`: the guarantees, checked after each scenario with `cluster.assertInvariants()`. An unfinished run has a live lease, a timer or an outside wait. A step that started is succeeded, re-run or compensated. A step that returned is compensated after it ran when its run is compensated or cancelled, and never in a succeeded run. A stored output was returned by the attempt and node that stored it. Finished runs leave no timers or staged events. Events are only published for succeeded roots and from the attempt that counts. `__tests__/invariants.spec.ts` checks the checker against rows written by hand.
- `chaos/chaos.spec.ts`: two servers and three workers run random workflows while seeded faults are injected (kills, freezes, graceful stops, network faults, store faults); then the cluster is healed, every run is driven to an end, and the invariants are checked.

Timings are compressed (`harness/env.ts`): a 1.2s lease, a 200ms heartbeat and a 150ms poll, so failover takes about a second. Specs that must tell a handover from an expired lease raise the lease or the poll interval.

## Adding a test

```ts
const cluster = useCluster({
  label: "my-area",
  nodes: [
    { name: "server-1", mode: "server" },
    { name: "worker-1", mode: "worker" },
  ],
})

it("resumes a run on a worker after the server dies", async () => {
  const c = cluster()
  const tx = c.tx()
  await c.node("server-1").start(WF.linear, tx, {
    script: { "linear-b": { gate: "go", node: "server-1" } },
  })
  await c.waitForJournal({ transactionId: tx, step: "linear-b", phase: "reached" })
  await c.node("server-1").kill()

  await c.waitForRun(tx, "succeeded")
  expect(nodesOf(await c.journal(tx), "linear-b")).toEqual(["server-1", "worker-1"])
  await c.assertInvariants()
})
```

- Wait on the journal or the run (`waitForJournal`, `waitForStep`, `waitForRun`), never on fixed sleeps, and end with `assertInvariants()`.
- Use `c.tx()` for transaction ids, so the invariants and artifacts cover the test's runs.
- New workflows go in `fixtures/workflows.ts`, with their ids in `fixtures/names.ts`, built from `scriptedStep`.
