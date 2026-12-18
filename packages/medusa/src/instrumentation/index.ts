import {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
  Query,
} from "@medusajs/framework"
import { ApiLoader, getHttpResponseFromError } from "@medusajs/framework/http"
import {
  context,
  Span,
  SpanKind,
  SpanStatusCode,
  trace,
} from "@medusajs/framework/opentelemetry/api"
import type { NodeSDKConfiguration } from "@medusajs/framework/opentelemetry/sdk-node"
import type { SpanExporter } from "@medusajs/framework/opentelemetry/sdk-trace"
import { TransactionOrchestrator } from "@medusajs/framework/orchestration"
import { Tracer } from "@medusajs/framework/telemetry"
import { ICachingModuleService } from "@medusajs/framework/types"
import {
  camelToSnakeCase,
  FeatureFlag,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import CacheModule from "../modules/caching"
import { configureWorkflowTracing } from "../modules/workflows"

const EXCLUDED_RESOURCES = [".vite", "virtual:"]

function shouldExcludeResource(resource: string) {
  return EXCLUDED_RESOURCES.some((excludedResource) =>
    resource.includes(excludedResource)
  )
}

const SENSITIVE_HEADER_PATTERN =
  /authorization|cookie|key|token|secret|session|password|credential/i

/**
 * Request headers reported as span attributes, without the ones that can carry
 * credentials or session identifiers.
 */
function getSafeHeaders(headers: Record<string, unknown> = {}) {
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([name]) => !SENSITIVE_HEADER_PATTERN.test(name)
    )
  )
}

export type HttpInstrumentationOptions = {
  /**
   * The query parameters whose values are reported in the `url.query` span
   * attribute. The values of other parameters are replaced with `REDACTED`.
   * Pass `"*"` to report the full query string.
   *
   * @defaultValue ["fields", "expand", "limit", "offset", "order", "with_deleted"]
   */
  allowedQueryParams?: string[] | "*"
}

const DEFAULT_ALLOWED_QUERY_PARAMS = [
  "fields",
  "expand",
  "limit",
  "offset",
  "order",
  "with_deleted",
]

function stripQueryString(url: string = "") {
  return url.split("?")[0]
}

function decodeQueryParamName(name: string) {
  try {
    return decodeURIComponent(name.replace(/\+/g, " "))
  } catch {
    return name
  }
}

function getRedactedQueryString(
  url: string = "",
  allowedQueryParams: string[] | "*"
) {
  const queryIndex = url.indexOf("?")
  const query = queryIndex === -1 ? "" : url.slice(queryIndex + 1)

  if (!query || allowedQueryParams === "*") {
    return query
  }

  const allowed = new Set(allowedQueryParams)

  return query
    .split("&")
    .map((param) => {
      const [rawName] = param.split("=")
      const name = decodeQueryParamName(rawName)

      return allowed.has(name.split("[")[0]) ? param : `${rawName}=REDACTED`
    })
    .join("&")
}

function setHttpStatusCode(span: Span, statusCode: number) {
  span.setAttributes({
    // "http.statusCode" is not a semantic convention, but it has been
    // reported for a while. Keep it alongside the canonical attribute, which
    // is what tracing backends use to classify the span.
    "http.statusCode": statusCode,
    "http.status_code": statusCode,
  })
}

/**
 * Errors thrown by a middleware or a route handler are converted into an HTTP
 * response by the error handler, which only runs once the span has already
 * been ended. Classifying the span from the status code the error maps to
 * keeps handled client errors (eg. INVALID_DATA -> 400) from being reported
 * as internal errors.
 */
function setSpanStatusFromError(span: Span, error: any) {
  const { statusCode } = getHttpResponseFromError(error)
  setHttpStatusCode(span, statusCode)

  if (statusCode >= 500) {
    span.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message || "Failed",
    })
  }
}

/**
 * Express hands back control before the response has been written, so the
 * final status code is only known once the response is flushed.
 */
function onResponseFinished(res: any): Promise<void> | void {
  if (res.writableEnded) {
    return
  }

  return new Promise<void>((resolve) => {
    res.once("finish", () => resolve())
    res.once("close", () => resolve())
  })
}

/**
 * Instrument the first touch point of the HTTP layer to report traces to
 * OpenTelemetry
 */
export function instrumentHttpLayer(options: HttpInstrumentationOptions = {}) {
  const allowedQueryParams =
    options.allowedQueryParams ?? DEFAULT_ALLOWED_QUERY_PARAMS
  const startCommand = require("../commands/start")
  const HTTPTracer = new Tracer("@medusajs/http", "2.0.0")

  startCommand.traceRequestHandler = async (
    requestHandler,
    req,
    res,
    handlerPath
  ) => {
    if (shouldExcludeResource(req.url!)) {
      return await requestHandler()
    }

    const url = stripQueryString(req.url)
    const query = getRedactedQueryString(req.url, allowedQueryParams)
    const traceName = handlerPath ?? `${req.method} ${url}`
    await HTTPTracer.trace(traceName, async (span) => {
      span.setAttributes({
        ...getSafeHeaders(req.headers),
        "http.route": handlerPath,
        "http.url": url,
        "http.method": req.method,
        ...(query ? { "url.query": query } : {}),
      })

      try {
        await requestHandler()
        await onResponseFinished(res)
      } finally {
        if (res.statusCode >= 500) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: `Failed with ${res.statusMessage}`,
          })
        }
        setHttpStatusCode(span, res.statusCode)
        span.end()
      }
    })
  }

  /**
   * Instrumenting the route handler to report traces to
   * OpenTelemetry
   */
  ApiLoader.traceRoute = (handler) => {
    return async (req, res) => {
      if (shouldExcludeResource(req.originalUrl)) {
        return await handler(req, res)
      }

      const label =
        req.route?.path ?? `${req.method} ${stripQueryString(req.originalUrl)}`
      const traceName = `route handler: ${label}`

      await HTTPTracer.trace(traceName, async (span) => {
        try {
          await handler(req, res)
        } catch (error) {
          setSpanStatusFromError(span, error)
          throw error
        } finally {
          span.end()
        }
      })
    }
  }

  /**
   * Instrumenting the middleware handler to report traces to
   * OpenTelemetry
   */
  ApiLoader.traceMiddleware = (handler) => {
    return async (
      req: MedusaRequest<any>,
      res: MedusaResponse,
      next: MedusaNextFunction
    ) => {
      if (shouldExcludeResource(req.originalUrl)) {
        return handler(req, res, next)
      }

      const traceName = `middleware: ${
        handler.name ? camelToSnakeCase(handler.name) : `anonymous`
      }`

      await HTTPTracer.trace(traceName, async (span) => {
        try {
          await handler(req, res, next)
        } catch (error) {
          setSpanStatusFromError(span, error)
          throw error
        } finally {
          span.end()
        }
      })
    }
  }
}

/**
 * Instrument the queries made using the remote query
 */
export function instrumentRemoteQuery() {
  const QueryTracer = new Tracer("@medusajs/query", "2.0.0")

  Query.instrument.graphQuery(async function (queryFn, queryOptions) {
    return await QueryTracer.trace(
      `query.graph: ${queryOptions.entity}`,
      async (span) => {
        span.setAttributes({
          "query.fields": queryOptions.fields,
        })
        try {
          return await queryFn()
        } catch (err) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: err.message,
          })
          throw err
        } finally {
          span.end()
        }
      }
    )
  })

  Query.instrument.remoteQuery(async function (queryFn, queryOptions) {
    const traceIdentifier =
      "entryPoint" in queryOptions
        ? queryOptions.entryPoint
        : "service" in queryOptions
          ? queryOptions.service
          : "__value" in queryOptions
            ? Object.keys(queryOptions.__value)[0]
            : "unknown source"

    return await QueryTracer.trace(
      `remoteQuery: ${traceIdentifier}`,
      async (span) => {
        span.setAttributes({
          "query.fields": "fields" in queryOptions ? queryOptions.fields : [],
        })

        try {
          return await queryFn()
        } catch (error) {
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: error.message,
          })
          throw error
        } finally {
          span.end()
        }
      }
    )
  })

  Query.instrument.remoteDataFetch(
    async function (fetchFn, serviceName, method, options) {
      return await QueryTracer.trace(
        `${camelToSnakeCase(serviceName)}.${camelToSnakeCase(method)}`,
        async (span) => {
          span.setAttributes({
            "fetch.select": options.select,
            "fetch.relations": options.relations,
          })

          try {
            return await fetchFn()
          } catch (error) {
            span.setStatus({
              code: SpanStatusCode.ERROR,
              message: error.message,
            })
            throw error
          } finally {
            span.end()
          }
        }
      )
    }
  )
}

/**
 * Instrument the workflows and steps execution
 */
export function instrumentWorkflows() {
  const WorkflowsTracer = new Tracer(
    "@medusajs/framework/workflows-sdk",
    "2.0.0"
  )

  const tracing: Parameters<typeof configureWorkflowTracing>[0] = {
    traceRun: async (run, metadata) => {
      return await WorkflowsTracer.trace(
        `workflow:${camelToSnakeCase(metadata.model_id)}`,
        async function (span) {
          span.setAttribute("workflow.transaction_id", metadata.transaction_id)

          if (metadata.flow_metadata) {
            Object.entries(metadata.flow_metadata).forEach(([key, value]) => {
              if (value !== undefined) {
                span.setAttribute(
                  `workflow.flow_metadata.${key}`,
                  value as string
                )
              }
            })
          }

          return await run().finally(() => span.end())
        }
      )
    },
    traceStep: async (step, metadata) => {
      return await WorkflowsTracer.trace(
        `step:${camelToSnakeCase(metadata.action)}:${metadata.type}`,
        async function (span) {
          Object.entries(metadata).forEach(([key, value]) => {
            span.setAttribute(`workflow.step.${key}`, value)
          })

          return await step().finally(() => span.end())
        }
      )
    },
  }

  configureWorkflowTracing(tracing)
  // The legacy workflow engine modules run workflows on the orchestrator.
  TransactionOrchestrator.traceTransaction = tracing.traceRun as any
  TransactionOrchestrator.traceStep = tracing.traceStep as any
}

export function instrumentCache() {
  if (!FeatureFlag.isFeatureEnabled("caching")) {
    return
  }

  const CacheTracer = new Tracer("@medusajs/caching", "2.0.0")
  const cacheModule_ = CacheModule as unknown as {
    service: ICachingModuleService & {
      traceGet: (
        cacheGetFn: () => Promise<any>,
        key: string,
        tags: string[]
      ) => Promise<any>
      traceSet: (
        cacheSetFn: () => Promise<any>,
        key: string,
        tags: string[],
        options: { autoInvalidate?: boolean }
      ) => Promise<any>
      traceClear: (
        cacheClearFn: () => Promise<any>,
        key: string,
        tags: string[],
        options: { autoInvalidate?: boolean }
      ) => Promise<any>
    }
  }

  cacheModule_.service.traceGet = async function (cacheGetFn, key, tags) {
    return await CacheTracer.trace(`cache.get`, async (span) => {
      span.setAttributes({
        "cache.key": key,
        "cache.tags": tags,
      })

      try {
        return await cacheGetFn()
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        })
        throw error
      } finally {
        span.end()
      }
    })
  }

  cacheModule_.service.traceSet = async function (
    cacheSetFn,
    key,
    tags,
    options = {}
  ) {
    return await CacheTracer.trace(`cache.set`, async (span) => {
      span.setAttributes({
        "cache.key": key,
        "cache.tags": tags,
        "cache.options": JSON.stringify(options),
      })

      try {
        return await cacheSetFn()
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        })
        throw error
      } finally {
        span.end()
      }
    })
  }

  cacheModule_.service.traceClear = async function (
    cacheClearFn,
    key,
    tags,
    options = {}
  ) {
    return await CacheTracer.trace(`cache.clear`, async (span) => {
      span.setAttributes({
        "cache.key": key,
        "cache.tags": tags,
        "cache.options": JSON.stringify(options),
      })

      try {
        return await cacheClearFn()
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        })
        throw error
      } finally {
        span.end()
      }
    })
  }
}

type KnexQuery = { __knexQueryUid?: string; sql: string }

/**
 * A statement without the values written into it: MikroORM puts them in the
 * SQL text itself, so knex (and pg) never get them separately. String and
 * number literals become `?`; quoted identifiers and `$1` placeholders stay.
 */
function withoutValues(sql: string) {
  return sql
    .replace(/'(?:[^']|'')*'/g, "?")
    .replace(/(?<![\w$."])-?\d+(?:\.\d+)?(?![\w"])/g, "?")
}

/**
 * Records a span for each query of the database connections Medusa creates
 * (`createPgConnection`), from knex's query events. It works the same in
 * bundled builds, where `pg` is compiled into the bundle and OpenTelemetry's
 * pg instrumentation, which patches `require("pg")`, never sees it.
 *
 * Only queries made inside another span (a request, a workflow) are recorded,
 * so boot and background queries don't start traces of their own. The
 * statement is recorded without its values (`withoutValues`). Transaction
 * statements (`BEGIN`, `COMMIT`) are left out: knex reports when they start,
 * not when they end.
 */
export function instrumentDatabase() {
  const DatabaseTracer = new Tracer("@medusajs/database", "2.0.0")
  ModulesSdkUtils.setPgConnectionTracer((connection) => {
    const spans = new Map<string, Span>()
    connection.on("query", (query: KnexQuery) => {
      if (!query.__knexQueryUid || !trace.getSpan(context.active())) {
        return
      }
      const operation = query.sql.match(/^\s*(\w+)/)?.[1]?.toUpperCase()
      spans.set(
        query.__knexQueryUid,
        DatabaseTracer.getOTTracer().startSpan(
          operation ? `pg.query:${operation}` : "pg.query",
          {
            kind: SpanKind.CLIENT,
            attributes: {
              "db.system": "postgresql",
              "db.statement": withoutValues(query.sql),
              ...(operation ? { "db.operation": operation } : {}),
            },
          }
        )
      )
    })
    connection.on("query-response", (_: unknown, query: KnexQuery) => {
      const span = spans.get(query.__knexQueryUid!)
      spans.delete(query.__knexQueryUid!)
      span?.end()
    })
    connection.on("query-error", (error: Error, query: KnexQuery) => {
      const span = spans.get(query.__knexQueryUid!)
      spans.delete(query.__knexQueryUid!)
      if (span) {
        span.recordException(error)
        span.setStatus({ code: SpanStatusCode.ERROR, message: error.message })
        span.end()
      }
    })
  })
}

let otelSdk: { shutdown(): Promise<void> } | undefined

/**
 * A helper function to configure the OpenTelemetry SDK with some defaults.
 * For better/more control, please configure the SDK manually.
 *
 * You will have to install the following packages within your app for
 * telemetry to work
 *
 * - @opentelemetry/sdk-node
 * - @opentelemetry/resources
 * - @opentelemetry/sdk-trace
 * - @opentelemetry/instrumentation
 */
export function registerOtel(
  options: Partial<NodeSDKConfiguration> & {
    serviceName: string
    exporter?: SpanExporter
    instrument?: Partial<{
      http: boolean | HttpInstrumentationOptions
      query: boolean
      workflows: boolean
      db: boolean
      cache: boolean
    }>
  }
) {
  const {
    exporter,
    serviceName,
    instrument,
    instrumentations,
    ...nodeSdkOptions
  } = {
    instrument: {},
    instrumentations: [],
    ...options,
  }

  const {
    Resource,
    resourceFromAttributes,
  } = require("@medusajs/framework/opentelemetry/resources")
  const { NodeSDK } = require("@medusajs/framework/opentelemetry/sdk-node")
  const {
    SimpleSpanProcessor,
  } = require("@medusajs/framework/opentelemetry/sdk-trace")

  if (instrument.db) {
    instrumentDatabase()
  }
  if (instrument.http) {
    instrumentHttpLayer(
      typeof instrument.http === "object" ? instrument.http : undefined
    )
  }
  if (instrument.query) {
    instrumentRemoteQuery()
  }
  if (instrument.workflows) {
    instrumentWorkflows()
  }
  if (instrument.cache) {
    instrumentCache()
  }

  const sdk = new NodeSDK({
    serviceName,
    /**
     * Older version of "@opentelemetry/resources" exports the "Resource" class.
     * Whereas, the new one exports the "resourceFromAttributes" method.
     */
    resource: resourceFromAttributes
      ? resourceFromAttributes({
          "service.name": serviceName,
        })
      : new Resource({ "service.name": serviceName }),
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
    ...nodeSdkOptions,
    instrumentations: instrumentations,
  } satisfies Partial<NodeSDKConfiguration>)

  sdk.start()
  otelSdk = sdk
  return sdk
}

/**
 * Shuts down the OpenTelemetry SDK that `registerOtel` started, so the spans
 * it still holds are exported. The `start` command calls it after the
 * application has shut down.
 */
export async function shutdownOtel() {
  const sdk = otelSdk
  otelSdk = undefined
  await sdk?.shutdown()
}
