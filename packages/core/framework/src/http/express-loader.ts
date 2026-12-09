import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { dynamicImport } from "@medusajs/utils"
import compression from "compression"
import cookieParser from "cookie-parser"
import express, { Express, RequestHandler, Response } from "express"
import session from "express-session"
import morgan from "morgan"
import path from "path"
import { createClient } from "redis"
import { configManager, HttpSecurityHeadersOptions } from "../config"
import { MedusaRequest, MedusaResponse } from "./types"
import {
  compressionOptions,
  shouldCompressResponse,
} from "./utils/http-compression"

const NOISY_ENDPOINTS_CHUNKS = ["@fs", "@id", "@vite", "@react", "node_modules"]

const LOGGABLE_QUERY_PARAMS = new Set([
  "limit",
  "offset",
  "order",
  "fields",
  "with_deleted",
])

/**
 * Replaces query parameter values in a URL with `[redacted]`, except for
 * parameters that never carry secrets or personal data.
 */
export function redactUrlForLog(url: string | undefined) {
  if (!url) {
    return url
  }

  const queryStart = url.indexOf("?")
  if (queryStart === -1) {
    return url
  }

  const hashStart = url.indexOf("#", queryStart)
  const queryEnd = hashStart === -1 ? url.length : hashStart

  const query = url
    .slice(queryStart + 1, queryEnd)
    .split("&")
    .map((pair) => {
      if (!pair) {
        return pair
      }

      const separator = pair.indexOf("=")
      const key = separator === -1 ? pair : pair.slice(0, separator)
      let decodedKey = key
      try {
        decodedKey = decodeURIComponent(key.replace(/\+/g, " "))
      } catch {
        // Ignore URI malformed errors and keep the original key
      }

      if (LOGGABLE_QUERY_PARAMS.has(decodedKey)) {
        return pair
      }

      return separator === -1 ? "[redacted]" : `${key}=[redacted]`
    })
    .join("&")

  return `${url.slice(0, queryStart)}?${query}`
}

export const isHealthCheck = (req: MedusaRequest) =>
  req.originalUrl.split("?")[0] === "/health"

/**
 * Resolves the `sameSite` and `secure` flags used for the session cookie.
 *
 * In production/staging the cookie must be `Secure`, but `sameSite` is kept
 * at `"lax"` rather than `"none"` to prevent CSRF: `SameSite=none` allows the
 * cookie to be attached to cross-site POSTs from a malicious page, which is
 * the root cause of GHSA-jhvc-qx3m-6r3q.
 */
export function resolveSessionCookieSecurity({
  isProduction,
  isStaging,
}: {
  isProduction: boolean
  isStaging: boolean
}): { sameSite: "lax" | boolean; secure: boolean } {
  if (isProduction || isStaging) {
    return { sameSite: "lax", secure: true }
  }
  return { sameSite: false, secure: false }
}

export function applySecurityHeaders(
  app: Express,
  options: HttpSecurityHeadersOptions = {}
) {
  app.disable("x-powered-by")

  if (options.enabled === false) {
    return
  }

  const frameAncestors = options.frameAncestors ?? ["'self'"]
  const contentSecurityPolicy = `frame-ancestors ${frameAncestors.join(" ")}`

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff")
    if (!options.frameAncestors) {
      res.setHeader("X-Frame-Options", "SAMEORIGIN")
    }
    res.setHeader("Content-Security-Policy", contentSecurityPolicy)
    next()
  })
}

export const STATIC_FILES_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox"

/**
 * Serves files under `/static` with a sandboxed Content Security Policy.
 */
export function serveStaticFiles(app: Express, dir: string) {
  // Currently we don't allow configuration of static files, but this can be revisited as needed.
  app.use(
    "/static",
    express.static(dir, {
      setHeaders: (res: Response) => {
        res.append(
          "Content-Security-Policy",
          STATIC_FILES_CONTENT_SECURITY_POLICY
        )
      },
    })
  )
}

export async function expressLoader({
  app,
  container,
}: {
  app: Express
  container: MedusaContainer
}): Promise<{
  app: Express
  shutdown: () => Promise<void>
}> {
  // Must run before the first await: other loaders register routes on `app` concurrently.
  applySecurityHeaders(
    app,
    configManager.config.projectConfig.http?.securityHeaders
  )

  const baseDir = configManager.baseDir
  const configModule = configManager.config
  const isProduction = configManager.isProduction
  const NODE_ENV = process.env.NODE_ENV || "development"
  const IS_DEV = NODE_ENV.startsWith("dev")
  const isStaging = NODE_ENV === "staging"
  const isTest = NODE_ENV === "test"
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  const { sameSite, secure } = resolveSessionCookieSecurity({
    isProduction,
    isStaging,
  })

  const { http, sessionOptions, cookieOptions } = configModule.projectConfig
  const sessionOpts = {
    name: sessionOptions?.name ?? "connect.sid",
    resave: sessionOptions?.resave ?? true,
    rolling: sessionOptions?.rolling ?? false,
    saveUninitialized: sessionOptions?.saveUninitialized ?? false,
    proxy: true,
    secret: sessionOptions?.secret ?? http?.cookieSecret,
    cookie: {
      sameSite,
      secure,
      maxAge: sessionOptions?.ttl ?? 10 * 60 * 60 * 1000,
      ...cookieOptions,
    },
    store: null as session.Store | null,
  }

  let redisClient: ReturnType<typeof createClient> | undefined

  if (configModule?.projectConfig.sessionOptions?.dynamodbOptions) {
    const storeFactory = await dynamicImport("connect-dynamodb")
    const client = await dynamicImport("@aws-sdk/client-dynamodb")
    const DynamoDBStore = storeFactory({ session })
    sessionOpts.store = new DynamoDBStore({
      ...configModule.projectConfig.sessionOptions.dynamodbOptions,
      client: new client.DynamoDBClient(
        configModule.projectConfig.sessionOptions.dynamodbOptions.clientOptions
      ),
    })
  } else if (configModule?.projectConfig?.redisUrl) {
    // connect-redis is ESM-only, so it can't go through require() or dynamicImport
    const { RedisStore } = await import("connect-redis")
    redisClient = createClient({
      ...configModule.projectConfig.redisOptions,
      url: configModule.projectConfig.redisUrl,
    })
    redisClient.on("error", (error) => {
      logger.error(`Redis session store error: ${error.message || error.code}`)
    })
    redisClient.connect().catch((error) => {
      logger.error(
        `Failed to connect to Redis session store: ${error.message || error.code}`
      )
    })
    sessionOpts.store = new RedisStore({
      client: redisClient,
      prefix: `${configModule?.projectConfig?.redisPrefix ?? ""}sess:`,
    })
  }

  app.set("trust proxy", 1)

  /**
   * Register the HTTP compression middleware when it's enabled through
   * `projectConfig.http.compression`. It has to be registered before the
   * route handlers so it can compress the responses they produce. The
   * `filter` additionally skips compression for requests that opt out via
   * the `x-no-compression` header.
   */
  const httpCompressionOptions = compressionOptions(configModule.projectConfig)
  if (httpCompressionOptions.enabled) {
    // `compression` ships its own copy of the Express types, so both its
    // filter input and its middleware output have to be bridged to the
    // Express types used here. `shouldCompressResponse` additionally reads
    // `req.scope` off the Medusa request, which only exists at runtime, hence
    // the casts through `unknown`.
    const compressionMiddleware = compression({
      ...httpCompressionOptions,
      filter:
        shouldCompressResponse as unknown as compression.CompressionFilter,
    }) as unknown as RequestHandler

    app.use(compressionMiddleware)
  }

  /**
   * Method to skip logging HTTP requests. We skip in test environment
   * and also exclude files served by vite during development
   */
  function shouldSkipHttpLog(req: MedusaRequest, res: MedusaResponse) {
    return (
      isTest ||
      isHealthCheck(req) ||
      NOISY_ENDPOINTS_CHUNKS.some((chunk) => req.url.includes(chunk)) ||
      !logger.shouldLog("http")
    )
  }

  let loggingMiddleware: RequestHandler

  /**
   * The middleware to use for logging. We write the log messages
   * using winston, but rely on morgan to hook into HTTP requests
   */
  if (!IS_DEV) {
    const jsonFormat = (tokens, req, res) => {
      const result = {
        level: "http",
        // client ip
        client_ip: req.ip || "-",

        // Request ID can be correlated with other logs (like error reports)
        request_id: req.requestId || "-",

        // Standard HTTP request properties
        http_version: tokens["http-version"](req, res),
        method: tokens.method(req, res),
        path: redactUrlForLog(tokens.url(req, res)),

        // Response details
        status: Number(tokens.status(req, res)),
        response_size: tokens.res(req, res, "content-length") || 0,
        request_size: tokens.req(req, res, "content-length") || 0,
        duration: Number(tokens["response-time"](req, res)),

        // Useful headers that might help in debugging or tracing
        referrer: redactUrlForLog(tokens.referrer(req, res)) || "-",
        user_agent: tokens["user-agent"](req, res),

        timestamp: new Date().toISOString(),
      }

      return JSON.stringify(result)
    }

    loggingMiddleware = morgan(jsonFormat, {
      skip: shouldSkipHttpLog,
    })
  } else {
    const devFormat = (tokens, req, res) =>
      [
        tokens.method(req, res),
        redactUrlForLog(tokens.url(req, res)),
        "←",
        redactUrlForLog(tokens.referrer(req, res)) || "-",
        `(${tokens.status(req, res) ?? "-"})`,
        "-",
        tokens["response-time"](req, res) ?? "-",
        "ms",
      ].join(" ")

    loggingMiddleware = morgan(devFormat, {
      skip: shouldSkipHttpLog,
      stream: {
        write: (message: string) => logger.http(message.trim()),
      },
    })
  }

  app.use(loggingMiddleware)
  app.use(cookieParser())
  app.use(session(sessionOpts))

  serveStaticFiles(app, path.join(baseDir, "static"))

  const shutdown = async () => {
    redisClient?.destroy()
  }

  return { app, shutdown }
}
