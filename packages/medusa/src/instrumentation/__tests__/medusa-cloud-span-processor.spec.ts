import {
  ROOT_CONTEXT,
  trace as traceApi,
} from "@medusajs/framework/opentelemetry/api"
import { resourceFromAttributes } from "@medusajs/framework/opentelemetry/resources"
import {
  ReadableSpan,
  TracerProvider,
} from "@medusajs/framework/opentelemetry/sdk-trace"
import { createMedusaCloudSpanProcessor } from "../medusa-cloud-span-processor"

const exported: ReadableSpan[] = []
const exporters: { url: string; env: NodeJS.ProcessEnv }[] = []

jest.mock(
  "@medusajs/framework/opentelemetry/exporter-trace-otlp-proto",
  () => ({
    OTLPTraceExporter: class {
      constructor({ url }: { url: string }) {
        exporters.push({ url, env: { ...process.env } })
      }
      export(spans: ReadableSpan[], done: (result: { code: number }) => void) {
        exported.push(...spans)
        done({ code: 0 })
      }
      shutdown() {
        return Promise.resolve()
      }
      forceFlush() {
        return Promise.resolve()
      }
    },
  })
)

const cloudEnv = {
  MEDUSA_CLOUD_TRACING: "true",
  MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318/",
  MEDUSA_CLOUD_OTEL_SERVICE_NAME: "cloud-env",
  MEDUSA_CLOUD_OTEL_RESOURCE_ATTRIBUTES:
    "medusajs.cloud.project_handle=project,medusajs.cloud.environment_handle=cloud-env",
  MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG: "1",
}

const trace = async (
  env: NodeJS.ProcessEnv,
  run: (tracer: ReturnType<TracerProvider["getTracer"]>) => void
) => {
  const processor = createMedusaCloudSpanProcessor(env)!
  const provider = new TracerProvider({
    resource: resourceFromAttributes({
      "service.name": "my-store",
      "deployment.environment": "production",
    }),
    spanProcessors: [processor],
  })
  run(provider.getTracer("test"))
  await provider.shutdown()
}

describe("createMedusaCloudSpanProcessor", () => {
  beforeEach(() => {
    exported.length = 0
    exporters.length = 0
  })

  it("returns nothing while Medusa Cloud doesn't trace the environment", () => {
    expect(createMedusaCloudSpanProcessor({})).toBeUndefined()
    expect(
      createMedusaCloudSpanProcessor({ ...cloudEnv, MEDUSA_CLOUD_TRACING: "" })
    ).toBeUndefined()
    expect(
      createMedusaCloudSpanProcessor({
        ...cloudEnv,
        MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT: "",
      })
    ).toBeUndefined()
  })

  it("exports to Medusa Cloud with its service name and resource attributes", async () => {
    await trace(cloudEnv, (tracer) =>
      tracer.startSpan("GET /store/products").end()
    )

    expect(exporters.map(({ url }) => url)).toEqual([
      "http://collector:4318/v1/traces",
    ])
    expect(exported.map(({ name }) => name)).toEqual(["GET /store/products"])
    expect(exported[0].resource.attributes).toEqual({
      "service.name": "cloud-env",
      "deployment.environment": "production",
      "medusajs.cloud.project_handle": "project",
      "medusajs.cloud.environment_handle": "cloud-env",
    })
  })

  it("keeps every span of a trace, or none, at Medusa Cloud's ratio", async () => {
    await trace(
      { ...cloudEnv, MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG: "0" },
      (tracer) => tracer.startSpan("dropped").end()
    )
    expect(exported).toEqual([])

    await trace(
      { ...cloudEnv, MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG: "0.5" },
      (tracer) => {
        for (let i = 0; i < 200; i++) {
          const root = tracer.startSpan("root")
          tracer
            .startSpan("child", {}, traceApi.setSpan(ROOT_CONTEXT, root))
            .end()
          root.end()
        }
      }
    )
    const spansPerTrace = new Map<string, number>()
    for (const span of exported) {
      const traceId = span.spanContext().traceId
      spansPerTrace.set(traceId, (spansPerTrace.get(traceId) ?? 0) + 1)
    }
    expect([...spansPerTrace.values()].every((count) => count === 2)).toBe(true)
    expect(spansPerTrace.size).toBeGreaterThan(50)
    expect(spansPerTrace.size).toBeLessThan(150)
  })

  it("doesn't send the project's OTLP headers or settings to Medusa Cloud", () => {
    process.env.OTEL_EXPORTER_OTLP_HEADERS = "x-api-key=secret"
    process.env.OTEL_EXPORTER_OTLP_TIMEOUT = "1000"
    try {
      createMedusaCloudSpanProcessor(cloudEnv)

      expect(exporters[0].env.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined()
      expect(exporters[0].env.OTEL_EXPORTER_OTLP_TIMEOUT).toBeUndefined()
      expect(process.env.OTEL_EXPORTER_OTLP_HEADERS).toEqual("x-api-key=secret")
      expect(process.env.OTEL_EXPORTER_OTLP_TIMEOUT).toEqual("1000")
    } finally {
      delete process.env.OTEL_EXPORTER_OTLP_HEADERS
      delete process.env.OTEL_EXPORTER_OTLP_TIMEOUT
    }
  })
})
