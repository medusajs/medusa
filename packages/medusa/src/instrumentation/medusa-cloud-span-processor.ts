import type {
  ReadableSpan,
  SpanProcessor,
} from "@medusajs/framework/opentelemetry/sdk-trace"

type Resource = ReadableSpan["resource"]

/**
 * Medusa Cloud sets `MEDUSA_CLOUD_TRACING=true` and `MEDUSA_CLOUD_OTEL_*`
 * variables on an environment it traces. They have names of their own so the
 * project's `OTEL_*` variables keep configuring the project's own tracing:
 * `registerOtel` adds this processor next to the project's, and it exports to
 * Medusa Cloud with Medusa Cloud's service name, resource attributes and
 * sampling ratio.
 *
 * Returns `undefined` when Medusa Cloud doesn't trace the environment.
 */
export function createMedusaCloudSpanProcessor(
  env: NodeJS.ProcessEnv = process.env
): SpanProcessor | undefined {
  const endpoint = env.MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT
  if (env.MEDUSA_CLOUD_TRACING !== "true" || !endpoint) {
    return
  }

  const {
    BatchSpanProcessor,
    TraceIdRatioBasedSampler,
  } = require("@medusajs/framework/opentelemetry/sdk-trace")
  const {
    resourceFromAttributes,
  } = require("@medusajs/framework/opentelemetry/resources")
  const { ROOT_CONTEXT } = require("@medusajs/framework/opentelemetry/api")

  const attributes: Record<string, string> = {}
  for (const pair of (env.MEDUSA_CLOUD_OTEL_RESOURCE_ATTRIBUTES ?? "").split(
    ","
  )) {
    const [key, ...value] = pair.split("=")
    if (key?.trim() && value.length) {
      attributes[key.trim()] = value.join("=").trim()
    }
  }
  if (env.MEDUSA_CLOUD_OTEL_SERVICE_NAME) {
    attributes["service.name"] = env.MEDUSA_CLOUD_OTEL_SERVICE_NAME
  }
  const cloudResource = resourceFromAttributes(attributes)

  const ratio = Number(env.MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG || 1)
  const sampler = new TraceIdRatioBasedSampler(
    ratio >= 0 && ratio <= 1 ? ratio : 1
  )

  const batch: SpanProcessor = new BatchSpanProcessor({
    exporter: createExporter(`${endpoint.replace(/\/+$/, "")}/v1/traces`),
  })

  // One merged resource per resource the spans come with, so the exporter
  // still groups the spans by resource
  const resources = new WeakMap<Resource, Resource>()
  const withCloudResource = (span: ReadableSpan): ReadableSpan => {
    let resource = resources.get(span.resource)
    if (!resource) {
      resource = span.resource.merge(cloudResource)
      resources.set(span.resource, resource!)
    }
    return Object.create(span, { resource: { value: resource } })
  }

  return {
    onStart() {},
    onEnd(span) {
      // The same decision for every span of a trace, and the same one as a
      // `traceidratio` sampler with this ratio
      const { decision } = sampler.shouldSample(
        ROOT_CONTEXT,
        span.spanContext().traceId
      )
      if (decision === 2 /* RECORD_AND_SAMPLED */) {
        batch.onEnd(withCloudResource(span))
      }
    },
    forceFlush: () => batch.forceFlush(),
    shutdown: () => batch.shutdown(),
  }
}

// The exporter reads OTEL_EXPORTER_OTLP_* variables (headers, certificates,
// timeout, compression) when it is created, even when given a URL. Those are
// the project's, for its own destination: hide them while it is created.
function createExporter(url: string) {
  const {
    OTLPTraceExporter,
  } = require("@medusajs/framework/opentelemetry/exporter-trace-otlp-proto")

  const hidden: Record<string, string | undefined> = {}
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("OTEL_EXPORTER_OTLP_")) {
      hidden[name] = process.env[name]
      delete process.env[name]
    }
  }
  try {
    return new OTLPTraceExporter({ url })
  } finally {
    Object.assign(process.env, hidden)
  }
}
