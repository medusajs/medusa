import { configManager } from "@medusajs/framework/config"
import type {
  ReadableSpan,
  SpanProcessor,
} from "@medusajs/framework/opentelemetry/sdk-trace"
import type { MedusaCloudOptions } from "@medusajs/framework/types"

type Resource = ReadableSpan["resource"]

/**
 * Medusa Cloud sets the `traces*` cloud options (from `MEDUSA_CLOUD_TRACING`
 * and `MEDUSA_CLOUD_OTEL_*` variables) on an environment it traces. They have
 * names of their own so the project's `OTEL_*` variables keep configuring the
 * project's own tracing: `registerOtel` adds this processor next to the
 * project's, and it exports to Medusa Cloud with Medusa Cloud's service name,
 * resource attributes and sampling ratio.
 *
 * Returns `undefined` when Medusa Cloud doesn't trace the environment.
 */
export function createMedusaCloudSpanProcessor(
  cloud: MedusaCloudOptions | undefined = loadedCloudOptions()
): SpanProcessor | undefined {
  const endpoint = cloud?.tracesEndpoint
  if (!endpoint) {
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

  const attributes: Record<string, string> = {
    ...cloud.tracesResourceAttributes,
  }
  if (cloud.tracesServiceName) {
    attributes["service.name"] = cloud.tracesServiceName
  }
  const cloudResource = resourceFromAttributes(attributes)

  const ratio = cloud.tracesSampleRatio ?? 1
  const sampler = new TraceIdRatioBasedSampler(
    ratio >= 0 && ratio <= 1 ? ratio : 1
  )

  const batch: SpanProcessor = new BatchSpanProcessor({
    exporter: createExporter(`${endpoint.replace(/\/+$/, "")}/v1/traces`),
  })

  // Spans share their provider's resource: merging it once keeps them grouped
  // under one resource in each export
  let source: Resource | undefined
  let merged: Resource | undefined
  const withCloudResource = (span: ReadableSpan): ReadableSpan => {
    if (span.resource !== source) {
      source = span.resource
      merged = source.merge(cloudResource)
    }
    return Object.create(span, { resource: { value: merged } })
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

// `registerOtel` runs from the project's instrumentation file, which `medusa
// start` loads after the config. Called before that, the config isn't loaded:
// Medusa Cloud doesn't trace then, instead of failing the start.
function loadedCloudOptions(): MedusaCloudOptions | undefined {
  try {
    return configManager.config?.projectConfig.cloud
  } catch {
    return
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
