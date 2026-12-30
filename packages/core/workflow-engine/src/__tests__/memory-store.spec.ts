import { MemoryStore } from "../store/memory/memory-store"
import { runStoreConformance } from "./__fixtures__/conformance"
import { FakeClock } from "./__fixtures__/testing"

runStoreConformance("MemoryStore", async () => {
  let clock = new FakeClock()
  const context = {
    store: new MemoryStore({ clock }),
    async reset() {
      clock = new FakeClock()
      context.store = new MemoryStore({ clock })
    },
    advance: (ms: number) => clock.advance(ms),
  }
  return context
})
