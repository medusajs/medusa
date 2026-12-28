import {
  Conformance,
  ConformanceContext,
  LEASE,
  newRun,
  UNIQUE,
} from "./helpers"
import { outboxConformance } from "./outbox"
import { queriesConformance } from "./queries"
import { recoveryConformance } from "./recovery"
import { runsConformance } from "./runs"
import { schedulesConformance } from "./schedules"
import { stepsConformance } from "./steps"
import { timersConformance } from "./timers"

export type { ConformanceContext } from "./helpers"

/**
 * The behaviour every store must have. `setup` returns a store over an empty
 * database; the context's `reset` empties it again before every test.
 */
export function runStoreConformance(
  name: string,
  setup: () => Promise<ConformanceContext>,
  teardown?: () => Promise<void>
) {
  describe(`${name} store conformance`, () => {
    let ctx: ConformanceContext

    beforeAll(async () => {
      ctx = await setup()
    })

    beforeEach(async () => {
      await ctx.reset()
    })

    afterAll(async () => {
      await teardown?.()
    })

    const t: Conformance = {
      get store() {
        return ctx.store
      },
      reset: () => ctx.reset(),
      advance: (ms) => ctx.advance(ms),
      now: async () => (await ctx.store.now()).getTime(),
      async created(run = newRun(), policy = UNIQUE) {
        const result = await ctx.store.createRun(run, policy, LEASE)
        if (result.kind !== "created") {
          throw new Error(`Expected a new run, got ${result.kind}`)
        }
        return result
      },
    }

    for (const suite of [
      runsConformance,
      stepsConformance,
      timersConformance,
      schedulesConformance,
      recoveryConformance,
      outboxConformance,
      queriesConformance,
    ]) {
      suite(t)
    }
  })
}
