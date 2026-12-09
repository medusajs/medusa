const mockConfigLoaderOverride = jest.fn()

jest.mock("../medusa-test-runner-utils", () => ({
  ...jest.requireActual("../medusa-test-runner-utils"),
  configLoaderOverride: (...args: unknown[]) =>
    mockConfigLoaderOverride(...args),
  clearInstances: jest.fn(),
  closeWaitingroomClient: jest.fn(),
}))

jest.mock("../database", () => ({
  ...jest.requireActual("../database"),
  dbTestUtilFactory: () => ({ shutdown: jest.fn() }),
}))

import { medusaIntegrationTestRunner } from "../medusa-test-runner"

const ENV_KEY = "MEDUSA_TEST_UTILS_RUNNER_ENV"

/**
 * The suite's `beforeAll` hook, captured instead of registered with Jest.
 */
function runnerBeforeAll(env: Record<string, string>) {
  let beforeAllHook: (() => Promise<void>) | undefined
  const globals = global as any
  const original = {
    describe: globals.describe,
    beforeAll: globals.beforeAll,
    beforeEach: globals.beforeEach,
    afterEach: globals.afterEach,
    afterAll: globals.afterAll,
  }
  Object.assign(globals, {
    describe: (_name: string, fn: () => void) => fn(),
    beforeAll: (fn: () => Promise<void>) => {
      beforeAllHook = fn
    },
    beforeEach: () => {},
    afterEach: () => {},
    afterAll: () => {},
  })
  try {
    medusaIntegrationTestRunner({ env, testSuite: () => {} })
  } finally {
    Object.assign(globals, original)
  }
  return beforeAllHook!
}

describe("medusaIntegrationTestRunner", () => {
  afterEach(() => {
    delete process.env[ENV_KEY]
    process.removeAllListeners("SIGTERM")
    process.removeAllListeners("SIGINT")
  })

  it("applies env before loading medusa-config, so it can set feature flags", async () => {
    let seenWhileLoadingConfig: string | undefined
    mockConfigLoaderOverride.mockImplementation(async () => {
      seenWhileLoadingConfig = process.env[ENV_KEY]
      throw new Error("stop after loading the config")
    })

    const beforeAll = runnerBeforeAll({ [ENV_KEY]: "true" })

    await expect(beforeAll()).rejects.toThrow("stop after loading the config")
    expect(seenWhileLoadingConfig).toBe("true")
    expect(process.env[ENV_KEY]).toBeUndefined()
  })
})
