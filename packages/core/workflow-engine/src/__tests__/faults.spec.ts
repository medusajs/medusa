import { memoryBackend } from "./__fixtures__/harness"
import { describeFaultScenarios } from "./__fixtures__/harness/scenarios"

describeFaultScenarios("MemoryStore", async () => memoryBackend())
