import { describeFaultScenarios } from "../../src/__tests__/__fixtures__/harness/scenarios"
import { postgresBackend } from "../utils/harness"

jest.setTimeout(60_000)

describeFaultScenarios("PostgresStore", postgresBackend)
