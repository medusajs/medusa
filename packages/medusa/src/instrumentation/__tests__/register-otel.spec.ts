const start = jest.fn()
const NodeSDK = jest.fn().mockImplementation(() => ({ start }))
const cloudSpanProcessor = { name: "medusa-cloud" }
const createMedusaCloudSpanProcessor = jest.fn()

jest.mock("@medusajs/framework/opentelemetry/sdk-node", () => ({ NodeSDK }))
jest.mock("../medusa-cloud-span-processor", () => ({
  createMedusaCloudSpanProcessor: () => createMedusaCloudSpanProcessor(),
}))
jest.mock("../../commands/start", () => {
  return {}
})

import { SimpleSpanProcessor } from "@medusajs/framework/opentelemetry/sdk-trace"
import { registerOtel } from "../index"

const exporter = {
  export: jest.fn(),
  shutdown: jest.fn(),
}
const spanProcessorsGiven = () => NodeSDK.mock.calls.at(-1)[0].spanProcessors

describe("registerOtel span processors", () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  it("only uses the application's while Medusa Cloud doesn't trace the environment", () => {
    registerOtel({ serviceName: "test", exporter })
    expect(spanProcessorsGiven()).toEqual([expect.any(SimpleSpanProcessor)])

    registerOtel({ serviceName: "test", spanProcessors: undefined })
    expect(spanProcessorsGiven()).toBeUndefined()
  })

  it("adds Medusa Cloud's next to the application's", () => {
    createMedusaCloudSpanProcessor.mockReturnValue(cloudSpanProcessor)
    const own = { name: "own" } as any

    registerOtel({ serviceName: "test", exporter })
    expect(spanProcessorsGiven()).toEqual([
      expect.any(SimpleSpanProcessor),
      cloudSpanProcessor,
    ])

    registerOtel({ serviceName: "test", spanProcessors: [own] })
    expect(spanProcessorsGiven()).toEqual([own, cloudSpanProcessor])
  })

  it("uses Medusa Cloud's alone when the application's would come from OTEL_* variables", () => {
    createMedusaCloudSpanProcessor.mockReturnValue(cloudSpanProcessor)

    registerOtel({ serviceName: "test", spanProcessors: undefined })
    expect(spanProcessorsGiven()).toEqual([cloudSpanProcessor])
  })
})
