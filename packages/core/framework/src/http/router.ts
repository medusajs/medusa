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
import { join, sep } from "path"
import { configManager } from "../config"
import { createAuditMiddleware, mergeAuditConfigRoutes } from "./audit"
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

type CachedMiddlewareDir = {
  middlewares: MiddlewareDescriptor[]
  errorHandler?: ErrorRequestHandler
  bodyParserConfigRoutes: BodyParserConfigRoute[]
  additionalDataValidatorRoutes: AdditionalDataValidatorRoute[]
  auditConfigRoutes: AuditConfigRoute[]
  auditNamespaces: string[]
}

type LiveRouteSlot = {
  descriptor: RouteDescriptor
  fn: RouteHandler
}

type CachedRouteLayers = {
  layers: any[]
  slot?: LiveRouteSlot
}

type LoadedHttpResources = {
  routes: RouteDescriptor[]
  routesFinder: RoutesFinder<RouteDescriptor>
  middlewares: MiddlewareDescriptor[]
  errorHandler?: ErrorRequestHandler
  bodyParserConfigRoutes: BodyParserConfigRoute[]
  additionalDataValidatorRoutes: AdditionalDataValidatorRoute[]
  auditConfigRoutes: AuditConfigRoute[]
  auditNamespaces: string[]
}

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

  #hmrEnabled = false

  /**
   * Per-sourceDir cache of loaded routes (absolutePath -> descriptors) and
   * middlewares, populated in HMR mode so reloads only re-read changed files.
   */
  readonly #dirRoutesCache = new Map<string, Map<string, RouteDescriptor[]>>()
  readonly #dirMiddlewareCache = new Map<string, CachedMiddlewareDir>()

  /**
   * Mutable handler slots for active routes in HMR mode (absolutePath -> method -> slot),
   * allowing handler-only edits to hot-swap in place without rebuilding the Express router.
   */
  readonly #liveRouteSlots = new Map<string, Map<string, LiveRouteSlot>>()

  /**
   * Cached Express router layers per RouteDescriptor / MiddlewareDescriptor
   * object identity in HMR mode, so structural rebuilds reuse compiled layers
   * for unchanged core/plugin/app routes instead of re-running path-to-regexp
   * over 1,500+ entries.
   */
  #layerCache = new WeakMap<
    MiddlewareDescriptor | RouteDescriptor,
    CachedRouteLayers
  >()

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

  async #scanMiddlewareDir(dir: string): Promise<CachedMiddlewareDir> {
    const middlewareLoader = new MiddlewareFileLoader()
    await middlewareLoader.scanDir(dir)
    return {
      middlewares: middlewareLoader.getMiddlewares(),
      errorHandler: middlewareLoader.getErrorHandler() as
        | ErrorRequestHandler
        | undefined,
      bodyParserConfigRoutes: middlewareLoader.getBodyParserConfigRoutes(),
      additionalDataValidatorRoutes:
        middlewareLoader.getAdditionalDataValidatorRoutes(),
      auditConfigRoutes: middlewareLoader.getAuditConfigRoutes(),
      auditNamespaces: middlewareLoader.getAuditNamespaces(),
    }
  }

  #assembleCachedResources(): LoadedHttpResources {
    const mergedRoutes = new RoutesLoader()
    let middlewares: MiddlewareDescriptor[] = []
    let sourceErrorHandler: ErrorRequestHandler | undefined
    let bodyParserConfigRoutes: BodyParserConfigRoute[] = []
    let additionalDataValidatorRoutes: AdditionalDataValidatorRoute[] = []
    let auditConfigRoutes: AuditConfigRoute[] = []
    let auditNamespaces: string[] = []

    for (const dir of this.#sourceDirs) {
      const dirRoutes = this.#dirRoutesCache.get(dir)
      if (dirRoutes) {
        for (const descriptors of dirRoutes.values()) {
          mergedRoutes.registerRoutes(descriptors)
        }
      }

      const dirMw = this.#dirMiddlewareCache.get(dir)
      if (dirMw) {
        if (dirMw.errorHandler) {
          sourceErrorHandler = dirMw.errorHandler
        }
        if (dirMw.middlewares.length) {
          middlewares = middlewares.concat(dirMw.middlewares)
        }
        if (dirMw.bodyParserConfigRoutes.length) {
          bodyParserConfigRoutes = bodyParserConfigRoutes.concat(
            dirMw.bodyParserConfigRoutes
          )
        }
        if (dirMw.additionalDataValidatorRoutes.length) {
          additionalDataValidatorRoutes = additionalDataValidatorRoutes.concat(
            dirMw.additionalDataValidatorRoutes
          )
        }
        if (dirMw.auditConfigRoutes.length) {
          auditConfigRoutes = auditConfigRoutes.concat(dirMw.auditConfigRoutes)
        }
        if (dirMw.auditNamespaces.length) {
          auditNamespaces = auditNamespaces.concat(dirMw.auditNamespaces)
        }
      }
    }

    return {
      routes: mergedRoutes.getRoutes(),
      routesFinder: new RoutesFinder<RouteDescriptor>(),
      middlewares,
      errorHandler: sourceErrorHandler,
      bodyParserConfigRoutes,
      additionalDataValidatorRoutes,
      auditConfigRoutes: mergeAuditConfigRoutes(auditConfigRoutes),
      auditNamespaces: [...new Set(auditNamespaces)],
    }
  }

  /**
   * Loads routes, middleware, bodyParserConfig routes, routes that have
   * opted out for Auth and CORS and the error handler.
   */
  async #loadHttpResources(): Promise<LoadedHttpResources> {
    if (this.#hmrEnabled) {
      for (const dir of this.#sourceDirs) {
        if (!this.#dirRoutesCache.has(dir)) {
          const routesLoader = new RoutesLoader()
          await routesLoader.scanDir(dir)
          const byFile = new Map<string, RouteDescriptor[]>()
          for (const route of routesLoader.getRoutes()) {
            const key = route.absolutePath ?? route.matcher
            let list = byFile.get(key)
            if (!list) {
              list = []
              byFile.set(key, list)
            }
            list.push(route)
          }
          this.#dirRoutesCache.set(dir, byFile)
        }

        if (!this.#dirMiddlewareCache.has(dir)) {
          this.#dirMiddlewareCache.set(dir, await this.#scanMiddlewareDir(dir))
        }
      }

      return this.#assembleCachedResources()
    }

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
        | ErrorRequestHandler
        | undefined,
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

      if (this.#hmrEnabled && route.absolutePath) {
        const slot: LiveRouteSlot = {
          descriptor: route,
          fn: handler,
        }
        let slots = this.#liveRouteSlots.get(route.absolutePath)
        if (!slots) {
          slots = new Map()
          this.#liveRouteSlots.set(route.absolutePath, slots)
        }
        slots.set(route.method, slot)

        const liveHandler: RouteHandler = (req, res) => slot.fn(req, res)
        this.#router[route.method.toLowerCase()](
          toExpressPath(route.matcher),
          wrapHandler(liveHandler)
        )
        return
      }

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
    this.#hmrEnabled = FeatureFlag.isFeatureEnabled("backend_hmr")
    if (this.#hmrEnabled) {
      ;(global as any).__MEDUSA_HMR_API_LOADER__ = this
    }

    await preloadPathToRegexp()

    const resources = await this.#loadHttpResources()
    this.#registerFromResources(resources)
  }

  #registerFromResources(resources: LoadedHttpResources) {
    const {
      errorHandler: sourceErrorHandler,
      middlewares,
      routes,
      routesFinder,
      bodyParserConfigRoutes,
      additionalDataValidatorRoutes,
      auditConfigRoutes,
      auditNamespaces,
    } = resources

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

      if (this.#hmrEnabled) {
        const cached = this.#layerCache.get(route)
        if (cached) {
          for (let i = 0; i < cached.layers.length; i++) {
            this.#router.stack.push(cached.layers[i])
          }
          if (cached.slot && "isRoute" in route && route.absolutePath) {
            let slots = this.#liveRouteSlots.get(route.absolutePath)
            if (!slots) {
              slots = new Map()
              this.#liveRouteSlots.set(route.absolutePath, slots)
            }
            slots.set(route.method, cached.slot)
          }
          return
        }

        const stackStart = this.#router.stack.length
        this.#registerExpressHandler(route)
        const slot =
          "isRoute" in route && route.absolutePath
            ? this.#liveRouteSlots.get(route.absolutePath)?.get(route.method)
            : undefined
        this.#layerCache.set(route, {
          layers: this.#router.stack.slice(stackStart),
          slot,
        })
        return
      }

      this.#registerExpressHandler(route)
    })

    this.#errorHandler = sourceErrorHandler ?? errorHandler()
  }

  /**
   * Incrementally reloads only the changed API files in HMR mode.
   *
   * - Handler-only edits to an existing route file hot-swap in place without
   *   touching the Express router or scanning any directories.
   * - Structural changes (new/deleted routes, added/removed HTTP methods,
   *   changed AUTHENTICATE/CORS flags, or middlewares.ts edits) update only
   *   the affected cache entries and rebuild the router from cached descriptors,
   *   never re-scanning unchanged core or plugin API directories.
   */
  async reloadFiles(
    changes: Array<{ action: "add" | "change" | "unlink"; file: string }>
  ): Promise<void> {
    if (!changes.length) {
      return
    }

    if (!this.#hmrEnabled || !this.#isRouterMounted) {
      this.clearAllResources()
      await this.load()
      return
    }

    let needsRouterRebuild = false
    let firstError: unknown
    const routesLoader = new RoutesLoader()

    for (const { action, file } of changes) {
      const sourceDir = this.#findSourceDirForFile(file)
      if (!sourceDir) {
        continue
      }

      if (
        file === join(sourceDir, "middlewares.ts") ||
        file === join(sourceDir, "middlewares.js")
      ) {
        try {
          this.#dirMiddlewareCache.set(
            sourceDir,
            await this.#scanMiddlewareDir(sourceDir)
          )
          needsRouterRebuild = true
        } catch (error) {
          firstError ??= error
        }
        continue
      }

      if (!RoutesLoader.isRouteFile(file, sourceDir)) {
        continue
      }

      let dirRoutes = this.#dirRoutesCache.get(sourceDir)
      if (!dirRoutes) {
        dirRoutes = new Map()
        this.#dirRoutesCache.set(sourceDir, dirRoutes)
      }

      if (action === "unlink") {
        if (dirRoutes.delete(file)) {
          needsRouterRebuild = true
        }
        continue
      }

      let newDescriptors: RouteDescriptor[]
      try {
        newDescriptors = await routesLoader.loadRouteFile(file, sourceDir)
      } catch (error) {
        // Keep the server alive, but replace any active handlers for this route
        // so hitting it surfaces the reload error instead of silently serving stale code.
        const existingSlots = this.#liveRouteSlots.get(file)
        if (existingSlots) {
          const brokenHandler: RouteHandler = () => {
            throw error
          }
          for (const slot of existingSlots.values()) {
            slot.fn = brokenHandler
          }
        }
        firstError ??= error
        continue
      }
      const existingSlots =
        action === "change" ? this.#liveRouteSlots.get(file) : undefined

      if (
        existingSlots &&
        this.#canHotSwapInPlace(existingSlots, newDescriptors)
      ) {
        for (const newDesc of newDescriptors) {
          const slot = existingSlots.get(newDesc.method)!
          slot.descriptor.handler = newDesc.handler
          slot.fn = ApiLoader.traceRoute
            ? ApiLoader.traceRoute(newDesc.handler, {
                route: newDesc.matcher,
                method: newDesc.method,
              })
            : newDesc.handler
        }
        dirRoutes.set(
          file,
          Array.from(existingSlots.values(), (s) => s.descriptor)
        )
      } else {
        if (newDescriptors.length) {
          dirRoutes.set(file, newDescriptors)
        } else {
          dirRoutes.delete(file)
        }
        needsRouterRebuild = true
      }
    }

    if (needsRouterRebuild) {
      this.#router.stack.splice(0)
      this.#liveRouteSlots.clear()
      this.#registerFromResources(this.#assembleCachedResources())
    }

    if (firstError) {
      throw firstError
    }
  }

  #findSourceDirForFile(file: string): string | undefined {
    let best: string | undefined
    for (const dir of this.#sourceDirs) {
      const prefix = dir.endsWith(sep) ? dir : `${dir}${sep}`
      if (file.startsWith(prefix) && (!best || dir.length > best.length)) {
        best = dir
      }
    }
    return best
  }

  #canHotSwapInPlace(
    existingSlots: Map<string, LiveRouteSlot>,
    newDescriptors: RouteDescriptor[]
  ): boolean {
    if (existingSlots.size !== newDescriptors.length) {
      return false
    }

    for (const newDesc of newDescriptors) {
      const slot = existingSlots.get(newDesc.method)
      if (!slot) {
        return false
      }
      const prev = slot.descriptor
      if (
        prev.matcher !== newDesc.matcher ||
        prev.optedOutOfAuth !== newDesc.optedOutOfAuth ||
        prev.shouldAppendAdminCors !== newDesc.shouldAppendAdminCors ||
        prev.shouldAppendAuthCors !== newDesc.shouldAppendAuthCors ||
        prev.shouldAppendStoreCors !== newDesc.shouldAppendStoreCors ||
        prev.shouldAppendRbacCors !== newDesc.shouldAppendRbacCors
      ) {
        return false
      }
    }

    return true
  }

  /**
   * Clear all API resources registered by this loader
   * Used by HMR to reset the API state before reloading
   */
  clearAllResources() {
    this.#router.stack.splice(0)
    this.#liveRouteSlots.clear()
    this.#dirRoutesCache.clear()
    this.#dirMiddlewareCache.clear()
    this.#layerCache = new WeakMap()
  }
}
