import { MedusaModule } from "@medusajs/modules-sdk"
import {
  ContainerRegistrationKeys,
  DEFAULT_RBAC_ACTOR_TYPES,
  FeatureFlag,
  isFileDisabled,
  Modules,
  parseCorsOrigins,
} from "@medusajs/utils"
import cors, { CorsOptions } from "cors"
import {
  type ErrorRequestHandler,
  type Express,
  type IRouter,
  type RequestHandler,
  Router,
} from "express"
import type {
  AdditionalDataValidatorRoute,
  AuditConfigRoute,
  BodyParserConfigRoute,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
  MiddlewareDescriptor,
  MiddlewareFunction,
  MiddlewareVerb,
  RouteDescriptor,
  RouteHandler,
} from "./types"

import { IAuditModuleService, Logger, MedusaContainer } from "@medusajs/types"
import { join } from "path"
import { configManager } from "../config"
import { createAuditMiddleware } from "./audit"
import { MiddlewareFileLoader } from "./middleware-file-loader"
import { applyLocale, authenticate, AuthType } from "./middlewares"
import { createBodyParserMiddlewaresStack } from "./middlewares/bodyparser"
import { ensurePublishableApiKeyMiddleware } from "./middlewares/ensure-publishable-api-key"
import { errorHandler } from "./middlewares/error-handler"
import { preloadPathToRegexp, RoutesFinder } from "./routes-finder"
import { RoutesLoader } from "./routes-loader"
import { RoutesSorter } from "./routes-sorter"
import { RestrictedFields } from "./utils/restricted-fields"
import { toExpressPath } from "./utils/to-express-path"
import { wrapHandler } from "./utils/wrap-handler"

export class ApiLoader {
  /**
   * Wrap the original route handler implementation for
   * instrumentation.
   */
  static traceRoute?: (
    handler: RouteHandler,
    route: { route: string; method: string }
  ) => RouteHandler

  /**
   * Wrap the original middleware handler implementation for
   * instrumentation.
   */
  static traceMiddleware?: (
    handler: RequestHandler | MiddlewareFunction,
    route: { route: string; method?: string }
  ) => RequestHandler | MiddlewareFunction

  /**
   * An express instance
   * @private
   */
  readonly #app: Express

  /**
   * Holds every route and middleware registered by this loader, so HMR
   * can clear them without touching the rest of the app's stack.
   */
  readonly #router: IRouter = Router()

  #isRouterMounted = false

  #errorHandler: ErrorRequestHandler = errorHandler()

  /**
   * Path from where to load the routes from
   * @private
   */
  readonly #sourceDirs: string[]

  readonly #logger: Logger

  readonly #container: MedusaContainer

  readonly #baseRestrictedFields: string[]

  readonly #storeRelationsLimit?: number

  constructor({
    app,
    sourceDir,
    baseRestrictedFields = [],
    storeRelationsLimit,
    container,
  }: {
    app: Express
    sourceDir: string | string[]
    baseRestrictedFields?: string[]
    storeRelationsLimit?: number
    container: MedusaContainer
  }) {
    this.#app = app
    this.#sourceDirs = Array.isArray(sourceDir) ? sourceDir : [sourceDir]
    this.#baseRestrictedFields = baseRestrictedFields ?? []
    this.#storeRelationsLimit = storeRelationsLimit
    this.#logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    this.#container = container
  }

  /**
   * Loads routes, middleware, bodyParserConfig routes, routes that have
   * opted out for Auth and CORS and the error handler.
   */
  async #loadHttpResources() {
    const routesLoader = new RoutesLoader()

    const middlewareLoader = new MiddlewareFileLoader()

    for (const dir of this.#sourceDirs) {
      await routesLoader.scanDir(dir)
      await middlewareLoader.scanDir(dir)
    }

    return {
      routes: routesLoader.getRoutes(),
      routesFinder: new RoutesFinder<RouteDescriptor>(),
      middlewares: middlewareLoader.getMiddlewares(),
      errorHandler: middlewareLoader.getErrorHandler() as
        ErrorRequestHandler | undefined,
      bodyParserConfigRoutes: middlewareLoader.getBodyParserConfigRoutes(),
      additionalDataValidatorRoutes:
        middlewareLoader.getAdditionalDataValidatorRoutes(),
      auditConfigRoutes: middlewareLoader.getAuditConfigRoutes(),
      auditNamespaces: middlewareLoader.getAuditNamespaces(),
    }
  }

  /**
   * Checks if a route file is disabled for a given matcher and method
   * by trying to find the corresponding route file path
   */
  #isRouteFileDisabled(matcher: string | RegExp): boolean {
    /**
     * A regular expression matcher does not map to a single route file on the
     * filesystem, so there is nothing to check for being disabled.
     */
    if (matcher instanceof RegExp) {
      return false
    }

    const routePathSegments = matcher
      .split("/")
      .filter(Boolean)
      .map((segment) => {
        if (segment.startsWith(":")) {
          return `[${segment.slice(1)}]`
        }
        return segment
      })

    for (const sourceDir of this.#sourceDirs) {
      for (const ext of [".ts", ".js"]) {
        const routeFilePath = join(
          sourceDir,
          ...routePathSegments,
          `route${ext}`
        )

        if (isFileDisabled(routeFilePath)) {
          return true
        }
      }
    }

    return false
  }

  /**
   * Registers a middleware or a route handler with Express
   */
  #registerExpressHandler(
    route: MiddlewareDescriptor | RouteDescriptor | RouteDescriptor
  ) {
    if ("isRoute" in route) {
      this.#logger.debug(`registering route ${route.method} ${route.matcher}`)
      const handler = ApiLoader.traceRoute
        ? ApiLoader.traceRoute(route.handler, {
            route: route.matcher,
            method: route.method,
          })
        : route.handler

      this.#router[route.method.toLowerCase()](
        toExpressPath(route.matcher),
        wrapHandler(handler)
      )

      return
    }

    if (!route.methods) {
      this.#logger.debug(`registering global middleware for ${route.matcher}`)

      const handler = ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(route.handler, {
            route: String(route.matcher),
          }) as RequestHandler)
        : (route.handler as RequestHandler)

      this.#router.use(toExpressPath(route.matcher), wrapHandler(handler))
      return
    }

    const methods = Array.isArray(route.methods)
      ? route.methods
      : [route.methods]
    methods.forEach((method) => {
      const isDisabled = this.#isRouteFileDisabled(route.matcher)
      if (isDisabled) {
        this.#logger.debug(
          `skipping disabled route middleware registration for ${method} ${route.matcher}`
        )
        return
      }

      this.#logger.debug(
        `registering route middleware ${method} ${route.matcher}`
      )

      const handler = ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(wrapHandler(route.handler), {
            route: String(route.matcher),
            method: method,
          }) as RequestHandler)
        : wrapHandler(route.handler)

      this.#router[method.toLowerCase()](toExpressPath(route.matcher), handler)
    })
  }

  /**
   * Registers the middleware for restricted fields
   */
  #assignRestrictedFields(
    baseRestrictedFields: string[],
    storeRelationsLimit?: number
  ) {
    this.#router.use(((
      req: MedusaRequest,
      _: MedusaResponse,
      next: MedusaNextFunction
    ) => {
      req.allowed = []
      next()
    }) as unknown as RequestHandler)

    this.#router.use("/store", ((
      req: MedusaRequest,
      _: MedusaResponse,
      next: MedusaNextFunction
    ) => {
      req.restrictedFields = new RestrictedFields()
      req.restrictedFields.add(baseRestrictedFields)
      req.storeRelationsLimit = storeRelationsLimit
      next()
    }) as unknown as RequestHandler)

    this.#router.use("/admin", ((
      req: MedusaRequest,
      _: MedusaResponse,
      next: MedusaNextFunction
    ) => {
      req.restrictedFields = new RestrictedFields()
      next()
    }) as unknown as RequestHandler)

    this.#router.use("/rbac", ((
      req: MedusaRequest,
      _: MedusaResponse,
      next: MedusaNextFunction
    ) => {
      req.restrictedFields = new RestrictedFields()
      next()
    }) as unknown as RequestHandler)
  }

  /**
   * Creates the options for the Cors middleware
   */
  #createCorsOptions(origin: string): CorsOptions {
    const { maxAge, exposedHeaders, allowedHeaders, methods } =
      configManager.config.projectConfig.http.corsOptions ?? {}

    const additionalOptions = Object.fromEntries(
      Object.entries({
        maxAge,
        exposedHeaders,
        allowedHeaders,
        methods,
      }).filter(([, value]) => value !== undefined)
    )

    return {
      ...additionalOptions,
      origin: parseCorsOrigins(origin),
      credentials: true,
      preflightContinue: false,
    }
  }

  /**
   * Assigns global cors middleware for a given prefix
   */
  #applyCorsMiddleware(
    routesFinder: RoutesFinder<RouteDescriptor>,
    namespace: string,
    toggleKey:
      | "shouldAppendAdminCors"
      | "shouldAppendAuthCors"
      | "shouldAppendStoreCors"
      | "shouldAppendRbacCors",
    corsOptions: CorsOptions
  ) {
    const logger = this.#logger
    const corsFn = cors(corsOptions)
    const corsMiddleware: RequestHandler = function corsMiddleware(
      req,
      res,
      next
    ) {
      let method: string = req.method
      if (req.method === "OPTIONS") {
        method = req.headers["access-control-request-method"] ?? req.method
      }

      const path = `${namespace}${req.path}`
      const matchingRoute = routesFinder.find(path, method as MiddlewareVerb)
      if (matchingRoute && matchingRoute[toggleKey] === true) {
        return corsFn(req, res, next)
      }

      logger.debug(`Skipping CORS middleware ${req.method} ${path}`)
      return next()
    }

    this.#router.use(
      namespace,
      ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(corsMiddleware, {
            route: namespace,
          }) as RequestHandler)
        : corsMiddleware
    )
  }

  /**
   * Applies the route middleware on a route. Encapsulates the logic
   * needed to pass the middleware via the trace calls
   */
  #applyAuthMiddleware(
    routesFinder: RoutesFinder<RouteDescriptor>,
    namespace: string,
    actorType: string | string[],
    authType: AuthType | AuthType[],
    options?: { allowUnauthenticated?: boolean; allowUnregistered?: boolean }
  ) {
    const logger = this.#logger
    logger.debug(`Registering auth middleware for prefix ${namespace}`)

    const originalFn = authenticate(actorType, authType, options)
    const authMiddleware: RequestHandler = function authMiddleware(
      req,
      res,
      next
    ) {
      const path = `${namespace}${req.path}`
      const matchingRoute = routesFinder.find(
        path,
        req.method as MiddlewareVerb
      )
      if (matchingRoute && matchingRoute.optedOutOfAuth) {
        logger.debug(`Skipping auth ${req.method} ${path}`)
        return next()
      }

      logger.debug(`Authenticating route ${req.method} ${path}`)
      return originalFn(req, res, next)
    }

    this.#router.use(
      namespace,
      ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(authMiddleware, {
            route: namespace,
          }) as RequestHandler)
        : authMiddleware
    )
  }

  /**
   * Apply the most specific body parser middleware to the router
   */
  #applyBodyParserMiddleware(
    namespace: string,
    routesFinder: RoutesFinder<BodyParserConfigRoute>
  ): void {
    this.#logger.debug(
      `Registering bodyparser middleware for prefix ${namespace}`
    )
    this.#router.use(
      namespace,
      createBodyParserMiddlewaresStack(
        namespace,
        routesFinder,
        ApiLoader.traceMiddleware
      )
    )
  }

  /**
   * Applies the route middleware on a route. Encapsulates the logic
   * needed to pass the middleware via the trace calls
   */
  #assignAdditionalDataValidator(
    namespace: string,
    routesFinder: RoutesFinder<AdditionalDataValidatorRoute>
  ) {
    const logger = this.#logger
    logger.debug(
      `Registering assignAdditionalDataValidator middleware for prefix ${namespace}`
    )

    const additionalDataValidator = function additionalDataValidator(
      req: MedusaRequest,
      _: MedusaResponse,
      next: MedusaNextFunction
    ) {
      const matchingRoute = routesFinder.find(
        req.path,
        req.method as MiddlewareVerb
      )
      if (matchingRoute && "deferredValidator" in matchingRoute) {
        // A failed load goes to the error handler, like a failed middleware
        return matchingRoute.deferredValidator.load().then((validator) => {
          req.additionalDataValidator = validator
          next()
        }, next)
      }
      if (matchingRoute && matchingRoute.validator) {
        logger.debug(
          `Using validator to validate additional data on ${req.method} ${req.path}`
        )
        req.additionalDataValidator = matchingRoute.validator
      }
      return next()
    }

    this.#router.use(
      namespace,
      ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(additionalDataValidator, {
            route: namespace,
          }) as RequestHandler)
        : (additionalDataValidator as RequestHandler)
    )
  }

  /**
   * Applies the middleware to authenticate the headers to contain
   * a `x-publishable-key` header
   */
  #applyStorePublishableKeyMiddleware(namespace: string) {
    this.#logger.debug(
      `Registering publishable key middleware for namespace ${namespace}`
    )
    const middleware = ApiLoader.traceMiddleware
      ? ApiLoader.traceMiddleware(ensurePublishableApiKeyMiddleware, {
          route: namespace,
        })
      : ensurePublishableApiKeyMiddleware

    this.#router.use(namespace, middleware as RequestHandler)
  }

  #applyLocaleMiddleware(namespace: string) {
    this.#logger.debug(
      `Registering locale middleware for namespace ${namespace}`
    )
    const middleware = ApiLoader.traceMiddleware
      ? ApiLoader.traceMiddleware(applyLocale, {
          route: namespace,
        })
      : applyLocale
    this.#router.use(namespace, middleware as RequestHandler)
  }

  /**
   * Registers the middleware recording audited requests. It must be the first
   * middleware, so that requests rejected by authentication or validation are
   * recorded too.
   */
  #applyAuditMiddleware(
    routesFinder: RoutesFinder<RouteDescriptor>,
    auditConfigRoutes: AuditConfigRoute[],
    auditNamespaces: string[]
  ) {
    if (!MedusaModule.isInstalled(Modules.AUDIT)) {
      return
    }

    this.#logger.debug("Registering audit middleware")

    let auditService: IAuditModuleService | undefined
    const auditMiddleware = createAuditMiddleware({
      routesFinder,
      auditNamespaces,
      auditRoutesFinder: auditConfigRoutes.length
        ? new RoutesFinder<AuditConfigRoute>(
            new RoutesSorter(auditConfigRoutes).sort([
              "static",
              "params",
              "regex",
              "wildcard",
              "global",
            ])
          )
        : undefined,
      getAuditService: () =>
        (auditService ??= this.#container.resolve<IAuditModuleService>(
          Modules.AUDIT
        )),
      logger: this.#logger,
    })

    this.#router.use(
      ApiLoader.traceMiddleware
        ? (ApiLoader.traceMiddleware(auditMiddleware, {
            route: "/",
          }) as RequestHandler)
        : auditMiddleware
    )
  }

  async load() {
    if (FeatureFlag.isFeatureEnabled("backend_hmr")) {
      ;(global as any).__MEDUSA_HMR_API_LOADER__ = this
    }

    await preloadPathToRegexp()

    const {
      errorHandler: sourceErrorHandler,
      middlewares,
      routes,
      routesFinder,
      bodyParserConfigRoutes,
      additionalDataValidatorRoutes,
      auditConfigRoutes,
      auditNamespaces,
    } = await this.#loadHttpResources()

    if (!this.#isRouterMounted) {
      this.#app.use(this.#router)

      // Kept on the app: Express skips mounted routers when passing errors on,
      // so errors from middlewares registered before the router would miss it
      const handleError: ErrorRequestHandler = (err, req, res, next) =>
        this.#errorHandler(err, req, res, next)
      this.#app.use(handleError)

      this.#isRouterMounted = true
    }

    this.#applyAuditMiddleware(routesFinder, auditConfigRoutes, auditNamespaces)

    this.#assignRestrictedFields(
      this.#baseRestrictedFields,
      this.#storeRelationsLimit
    )

    /**
     * Parse request body on all the requests and use the routes finder
     * to pick the best matching config for the given route.
     */
    const bodyParserRoutesFinder = new RoutesFinder<BodyParserConfigRoute>(
      new RoutesSorter(bodyParserConfigRoutes).sort([
        "static",
        "params",
        "regex",
        "wildcard",
        "global",
      ])
    )
    this.#applyBodyParserMiddleware("/", bodyParserRoutesFinder)

    /**
     * Use the routes finder to pick the additional data validator
     * to be applied on the current request
     */
    if (additionalDataValidatorRoutes.length) {
      const additionalDataValidatorRoutesFinder =
        new RoutesFinder<AdditionalDataValidatorRoute>(
          new RoutesSorter(additionalDataValidatorRoutes).sort([
            "static",
            "params",
            "regex",
            "wildcard",
            "global",
          ])
        )
      this.#assignAdditionalDataValidator(
        "/",
        additionalDataValidatorRoutesFinder
      )
    }

    /**
     * CORS and Auth setup for admin routes
     */
    this.#applyCorsMiddleware(
      routesFinder,
      "/admin",
      "shouldAppendAdminCors",
      this.#createCorsOptions(configManager.config.projectConfig.http.adminCors)
    )
    this.#applyAuthMiddleware(routesFinder, "/admin", "user", [
      "bearer",
      "session",
      "api-key",
    ])

    /**
     * CORS and Auth setup for the RBAC routes. They are not admin routes, but
     * they are consumed by the admin dashboard and therefore fall back to its
     * CORS origins. "http.rbacCors" replaces them for other clients.
     *
     * Unlike the admin routes, the allowed actor types are configurable via
     * "http.rbacActorTypes" (defaults to ["user"]). Secret API keys are not
     * accepted: "authenticate" only supports them when the actor types are
     * exactly ["user"]
     */
    this.#applyCorsMiddleware(
      routesFinder,
      "/rbac",
      "shouldAppendRbacCors",
      this.#createCorsOptions(
        configManager.config.projectConfig.http.rbacCors ||
          configManager.config.projectConfig.http.adminCors
      )
    )
    this.#applyAuthMiddleware(
      routesFinder,
      "/rbac",
      configManager.config.projectConfig.http.rbacActorTypes ??
        DEFAULT_RBAC_ACTOR_TYPES,
      ["bearer", "session"]
    )

    this.#applyCorsMiddleware(
      routesFinder,
      "/store",
      "shouldAppendStoreCors",
      this.#createCorsOptions(configManager.config.projectConfig.http.storeCors)
    )
    /**
     * Publishable key check, CORS and auth setup for store routes.
     */
    this.#applyStorePublishableKeyMiddleware("/store")

    this.#applyLocaleMiddleware("/store")

    this.#applyAuthMiddleware(
      routesFinder,
      "/store",
      "customer",
      ["bearer", "session"],
      {
        allowUnauthenticated: true,
      }
    )

    /**
     * Apply CORS middleware for "/auth" routes
     */
    this.#applyCorsMiddleware(
      routesFinder,
      "/auth",
      "shouldAppendAuthCors",
      this.#createCorsOptions(configManager.config.projectConfig.http.authCors)
    )

    const collectionToSort = ([] as (MiddlewareDescriptor | RouteDescriptor)[])
      .concat(middlewares)
      .concat(routes)

    const sortedRoutes = new RoutesSorter(collectionToSort).sort()
    sortedRoutes.forEach((route) => {
      if ("isRoute" in route) {
        routesFinder.add(route)
      }
      this.#registerExpressHandler(route)
    })

    this.#errorHandler = sourceErrorHandler ?? errorHandler()
  }

  /**
   * Clear all API resources registered by this loader
   * Used by HMR to reset the API state before reloading
   */
  clearAllResources() {
    this.#router.stack.splice(0)
  }
}
