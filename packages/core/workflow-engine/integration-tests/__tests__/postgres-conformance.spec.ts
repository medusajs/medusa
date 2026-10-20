import { runPostgresConformance } from "../utils/conformance"

jest.setTimeout(30_000)

runPostgresConformance(false)
