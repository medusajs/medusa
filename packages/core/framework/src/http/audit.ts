import type {
  AuditOutcome,
  CreateAuditLogDTO,
  IAuditModuleService,
  Logger,
} from "@medusajs/types"
import { isObject, singularize, toSnakeCase } from "@medusajs/utils"
import type { NextFunction, Request, Response } from "express"
import { DeferredSetting } from "./deferred-setting"
import type { RoutesFinder } from "./routes-finder"
import type {
  AuditConfigRoute,
  AuditRequest,
  AuditResource,
  AuditRouteConfig,
  MiddlewareVerb,
  RouteDescriptor,
} from "./types"

const DEFAULT_AUDITED_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])
const DEFAULT_AUDITED_PREFIXES = ["/admin", "/rbac", "/auth"]

const MAX_USER_AGENT_LENGTH = 512
const MAX_PATH_LENGTH = 2048
// The request ID can come from the `x-request-id` header.
const MAX_REQUEST_ID_LENGTH = 128

/**
 * Keeps one route per matcher and method. A later route replaces an earlier
 * one, except that two objects are shallow-merged so an application can add to
 * a core setting without restating it.
 */
export function mergeAuditConfigRoutes(
  routes: AuditConfigRoute[]
): AuditConfigRoute[] {
  const merged = new Map<string, AuditConfigRoute>()

  for (const route of routes) {
    for (const method of route.methods) {
      const key = `${String(route.matcher)} ${method}`
      const existing = merged.get(key)

      merged.set(key, {
        matcher: route.matcher,
        methods: [method],
        config: existing
          ? mergeAuditSettings(existing.config, route.config)
          : route.config,
      })
    }
  }

  return [...merged.values()]
}

type AuditConfigRouteSetting = AuditConfigRoute["config"]

const isConfigObject = (setting: AuditConfigRouteSetting) =>
  DeferredSetting.isDeferredSetting(setting) || isObject(setting)

const resolveAuditConfig = async (
  setting: AuditConfigRouteSetting
): Promise<AuditRouteConfig> =>
  DeferredSetting.isDeferredSetting(setting)
    ? await setting.load()
    : (setting as AuditRouteConfig)

function mergeAuditSettings(
  previous: AuditConfigRouteSetting,
  next: AuditConfigRouteSetting
): AuditConfigRouteSetting {
  if (!isConfigObject(previous) || !isConfigObject(next)) {
    return next
  }

  if (
    DeferredSetting.isDeferredSetting(previous) ||
    DeferredSetting.isDeferredSetting(next)
  ) {
    return new DeferredSetting(async () => ({
      ...(await resolveAuditConfig(previous)),
      ...(await resolveAuditConfig(next)),
    }))
  }

  return { ...(previous as AuditRouteConfig), ...(next as AuditRouteConfig) }
}

export function isAuditedByDefault(method: string, path: string): boolean {
  if (!DEFAULT_AUDITED_METHODS.has(method)) {
    return false
  }

  return DEFAULT_AUDITED_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  )
}

/**
 * Maps the `:param` segments of a route pattern to the values in the path.
 */
export function getRouteParams(
  pattern: string,
  path: string
): Record<string, string> {
  const patternSegments = pattern.split("/")
  const pathSegments = path.split("/")
  const params: Record<string, string> = {}

  patternSegments.forEach((segment, index) => {
    if (!segment.startsWith(":") || pathSegments[index] === undefined) {
      return
    }

    params[segment.slice(1)] = safeDecode(pathSegments[index])
  })

  return params
}

const isParamSegment = (segment: string) => segment.startsWith(":")

const toSegments = (path: string) => path.split("/").filter(Boolean)

/**
 * How many segments of the longest matching namespace the route starts with.
 */
function getNamespaceLength(
  segments: string[],
  namespaces: string[]
): number | undefined {
  let longest: number | undefined

  for (const namespace of namespaces) {
    const namespaceSegments = toSegments(namespace.toLowerCase())
    const matches =
      namespaceSegments.length > 0 &&
      namespaceSegments.every(
        (segment, index) => segments[index]?.toLowerCase() === segment
      )

    if (matches && namespaceSegments.length > (longest ?? 0)) {
      longest = namespaceSegments.length
    }
  }

  return longest
}

/**
 * Splits a route pattern into the resource it names, the parameter holding
 * its ID, and what follows. With path parameters, the type is the segment
 * before the last one. Without any, it's the first segment after the
 * namespace, which defaults to the first segment (`/admin`).
 */
function parseAuditRoute(
  pattern: string,
  namespaces: string[] = []
): { type: string; idParam: string | undefined; rest: string[] } | undefined {
  const segments = toSegments(pattern)
  const namespaceLength = getNamespaceLength(segments, namespaces)
  const firstIndex = namespaceLength ?? Math.min(1, segments.length - 1)

  let paramIndex = segments.length - 1
  while (paramIndex >= 0 && !isParamSegment(segments[paramIndex])) {
    paramIndex--
  }

  const lowestIndex = namespaceLength ?? 0
  let typeIndex = paramIndex >= 0 ? paramIndex - 1 : firstIndex
  while (typeIndex > lowestIndex && isParamSegment(segments[typeIndex])) {
    typeIndex--
  }

  const typeSegment = typeIndex >= lowestIndex ? segments[typeIndex] : undefined
  if (!typeSegment || !/^[\w-]+$/.test(typeSegment)) {
    return
  }

  const words = typeSegment.split("-")
  words[words.length - 1] = singularize(words[words.length - 1])

  return {
    type: words.join("_"),
    idParam: paramIndex >= 0 ? segments[paramIndex].slice(1) : undefined,
    rest: segments
      .slice(Math.max(paramIndex, typeIndex) + 1)
      .map((segment) => toSnakeCase(segment)),
  }
}

/**
 * The default resource, deduced from the route pattern. A route without path
 * parameters reads the ID from the response body, which holds a created
 * resource under its type (`{ product: { id } }`).
 */
export function getDefaultAuditResource(
  pattern: string,
  params: Record<string, string>,
  body?: unknown,
  namespaces?: string[]
): AuditResource | undefined {
  const route = parseAuditRoute(pattern, namespaces)
  if (!route) {
    return
  }

  if (route.idParam) {
    return { type: route.type, id: params[route.idParam] ?? null }
  }

  const createdId = isObject(body)
    ? (body as Record<string, { id?: unknown }>)[route.type]?.id
    : undefined

  return {
    type: route.type,
    id: typeof createdId === "string" ? createdId : null,
  }
}

/**
 * The default action: the resource followed by what the route does to it.
 * Segments after the resource name the operation (`order.cancel`,
 * `product.batch`); without any, the method does (`product.create`,
 * `product.update`, `product.delete`).
 */
export function getDefaultAuditAction(
  method: string,
  pattern: string,
  namespaces?: string[]
): string {
  const route = parseAuditRoute(pattern, namespaces)
  if (!route) {
    return `${method} ${pattern}`
  }

  const parts = [route.type, ...route.rest]
  if (method === "DELETE") {
    parts.push("delete")
  } else if (!route.rest.length) {
    parts.push(method === "POST" && !route.idParam ? "create" : "update")
  }

  return parts.join(".")
}

export function getAuditOutcome(statusCode: number): AuditOutcome {
  if (statusCode === 401 || statusCode === 403) {
    return "denied"
  }

  return statusCode >= 400 ? "failed" : "succeeded"
}

export function resolveAuditActor(req: AuditRequest): {
  actor_type: string
  actor_id: string | null
  impersonator_id: string | null
  metadata: Record<string, unknown>
} {
  const authContext = req.auth_context
  const metadata: Record<string, unknown> = {}

  if (!authContext?.actor_id) {
    if (authContext?.auth_identity_id) {
      metadata.auth_identity_id = authContext.auth_identity_id
    }

    return {
      actor_type: "anonymous",
      actor_id: null,
      impersonator_id: null,
      metadata,
    }
  }

  const createdBy = (req as { secret_key_context?: { created_by?: string } })
    .secret_key_context?.created_by
  if (createdBy) {
    metadata.api_key_created_by = createdBy
  }

  return {
    actor_type: authContext.actor_type,
    actor_id: authContext.actor_id,
    impersonator_id:
      typeof authContext.impersonator_id === "string" &&
      authContext.impersonator_id
        ? authContext.impersonator_id
        : null,
    metadata,
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function toDataObject(value: unknown): Record<string, unknown> | null {
  return isObject(value) ? (value as Record<string, unknown>) : null
}

export type AuditMiddlewareOptions = {
  routesFinder: RoutesFinder<RouteDescriptor>
  auditRoutesFinder?: RoutesFinder<AuditConfigRoute>
  /**
   * Path prefixes that are never the resource, such as `/v1/admin`.
   */
  auditNamespaces?: string[]
  getAuditService: () => IAuditModuleService
  logger: Logger
}

/**
 * Records audited requests once their response is sent. Nothing it does may
 * throw into, delay, or alter the request or its response: every failure is
 * logged and the request goes on.
 */
export function createAuditMiddleware({
  routesFinder,
  auditRoutesFinder,
  auditNamespaces = [],
  getAuditService,
  logger,
}: AuditMiddlewareOptions) {
  const callSafely = <T>(
    label: string,
    route: string,
    fn: () => T
  ): T | undefined => {
    try {
      return fn()
    } catch (error) {
      logger.warn(
        `Audit: the ${label} function of ${route} threw and was ignored: ${error?.message}`
      )
      return
    }
  }

  const startRecording = (req: Request, res: Response) => {
    const method = req.method
    const path = req.path.slice(0, MAX_PATH_LENGTH)

    const setting = auditRoutesFinder?.find(
      path,
      method as MiddlewareVerb
    )?.config

    const shouldRecord =
      setting === undefined ? isAuditedByDefault(method, path) : !!setting

    if (!shouldRecord) {
      return
    }

    let config: AuditRouteConfig = isObject(setting)
      ? (setting as AuditRouteConfig)
      : {}
    // A config the build manifest deferred loads while the request runs, and
    // the record waits for it. If it fails, the defaults are recorded.
    let configReady: Promise<void> | undefined
    if (DeferredSetting.isDeferredSetting(setting)) {
      configReady = setting.load().then(
        (loaded) => {
          config = loaded
        },
        (error) => {
          logger.warn(
            `Audit: failed to load the audit setting of ${method} ${path}, recording the defaults: ${error?.message}`
          )
        }
      )
    }
    const startedAt = new Date()

    // Only a reference is kept, for the ID of a created resource and for the
    // route's own setting functions.
    let responseBody: unknown
    const originalJson = res.json
    res.json = function auditJson(this: Response, body?: unknown) {
      responseBody = body
      return originalJson.call(this, body)
    } as Response["json"]

    let recorded = false
    const record = (closedEarly: boolean) => {
      if (recorded) {
        return
      }
      recorded = true

      const endedAt = new Date()
      if (configReady) {
        void configReady.then(() => write(closedEarly, endedAt))
      } else {
        write(closedEarly, endedAt)
      }
    }

    const write = (closedEarly: boolean, endedAt: Date) => {
      try {
        const auditReq = req as unknown as AuditRequest
        const statusCode = res.statusCode
        const succeeded = statusCode < 400
        const body = succeeded ? responseBody : undefined

        const matchedRoute = routesFinder.find(path, method as MiddlewareVerb)
        // Without a route pattern (an unknown route), nothing is deduced from
        // the raw path, which the caller controls.
        const matcher = matchedRoute?.matcher ?? req.route?.path
        // A middleware's matcher can be a regular expression, which isn't a
        // route pattern.
        const pattern = typeof matcher === "string" ? matcher : undefined
        const route = pattern ?? path

        const params = getRouteParams(route, path)
        if (matchedRoute) {
          auditReq.params = { ...auditReq.params, ...params }
        }

        const resource =
          (config.resource &&
            callSafely("resource", route, () =>
              config.resource!(auditReq, body)
            )) ||
          (pattern
            ? getDefaultAuditResource(pattern, params, body, auditNamespaces)
            : undefined)

        const requestData =
          config.requestData &&
          callSafely("requestData", route, () => config.requestData!(auditReq))

        const responseData =
          config.responseData &&
          callSafely("responseData", route, () =>
            config.responseData!(auditReq, body)
          )

        const routeMetadata =
          config.metadata &&
          callSafely("metadata", route, () => config.metadata!(auditReq, body))

        const {
          actor_type,
          actor_id,
          impersonator_id,
          metadata: actorMetadata,
        } = resolveAuditActor(auditReq)
        const metadata = { ...toDataObject(routeMetadata), ...actorMetadata }
        if (closedEarly) {
          metadata.connection_closed = true
        }

        const userAgent = req.get("user-agent")
        const entry: CreateAuditLogDTO = {
          action:
            config.action ??
            (pattern
              ? getDefaultAuditAction(method, pattern, auditNamespaces)
              : `${method} ${path}`),
          actor_type,
          actor_id,
          impersonator_id,
          resource_type: resource?.type ?? null,
          resource_id: resource?.id ?? null,
          outcome: getAuditOutcome(statusCode),
          started_at: startedAt,
          ended_at: endedAt,
          request: {
            method,
            route,
            path,
            status_code: statusCode,
            request_id:
              (req as { requestId?: string }).requestId?.slice(
                0,
                MAX_REQUEST_ID_LENGTH
              ) ?? null,
            ip_address:
              (req as { request_context?: { ip_address?: string } })
                .request_context?.ip_address ??
              req.ip ??
              null,
            user_agent: userAgent
              ? userAgent.slice(0, MAX_USER_AGENT_LENGTH)
              : null,
          },
          request_data: toDataObject(requestData),
          response_data: toDataObject(responseData),
          metadata: Object.keys(metadata).length ? metadata : null,
        }

        getAuditService().createAuditLogs(entry)
      } catch (error) {
        logger.warn(
          `Audit: failed to record ${method} ${path}: ${error?.message}`
        )
      }
    }

    res.once("finish", () => record(false))
    res.once("close", () => record(!res.writableFinished))
  }

  return function auditMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    try {
      startRecording(req, res)
    } catch (error) {
      logger.warn(
        `Audit: failed to prepare the audit log of ${req.method} ${req.path}: ${error?.message}`
      )
    }

    next()
  }
}
