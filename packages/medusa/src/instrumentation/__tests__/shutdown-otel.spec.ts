const start = jest.fn()
const shutdown = jest.fn().mockResolvedValue(undefined)

jest.mock("@medusajs/framework/opentelemetry/sdk-node", () => ({
  NodeSDK: jest.fn().mockImplementation(() => ({ start, shutdown })),
}))

jest.mock("../../commands/start", () => {
  return {}
})

import { registerOtel, shutdownOtel } from "../index"

describe("shutdownOtel", () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  it("should shut down the SDK started by registerOtel once", async () => {
    registerOtel({ serviceName: "test" })
    expect(start).toHaveBeenCalledTimes(1)

    await shutdownOtel()
    await shutdownOtel()

    expect(shutdown).toHaveBeenCalledTimes(1)
  })

  it("should do nothing when registerOtel wasn't called", async () => {
    await shutdownOtel()

    expect(shutdown).not.toHaveBeenCalled()
  })
})
