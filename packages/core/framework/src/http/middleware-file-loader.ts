import { z, type ZodRawShape } from "@medusajs/deps/zod"
import {
  deferredLoad,
  dynamicImport,
  FileSystem,
  getBuildManifest,
  isFileSkipped,
  isObject,
} from "@medusajs/utils"
import { join } from "path"

import { logger } from "../logger"
import { mergeAuditConfigRoutes } from "./audit"
import { DeferredSetting } from "./deferred-setting"
import { errorHandler as createErrorHandler } from "./middlewares/error-handler"
import {
  type AdditionalDataValidatorRoute,
  type AuditConfigRoute,
  type BodyParserConfigRoute,
  HTTP_METHODS,
  type MedusaErrorHandlerFunction,
  type MiddlewareDescriptor,
  type MiddlewaresConfig,
  type MiddlewareVerb,
} from "./types"

/**
 * File name that is used to indicate that the file is a middleware file
 */
const MIDDLEWARE_FILE_NAME = "middlewares"

/**
 * Exports for a middleware file described in the build manifest, without
 * importing it: each middleware imports the file on its first request and
 * delegates to the middleware at the same position.
 *
 * Settings the manifest can only record the presence of (a route's
 * `additionalDataValidator` or `audit` object, the file's `errorHandler`) are
 * read from the file the same way, on first use. A file marked `importAtBoot`
 * is imported instead.
 */
function middlewareExportsFromBuildManifest(
  absolutePath: string
): Record<string, unknown> | undefined {
  const entry = getBuildManifest()?.middlewares?.[absolutePath]
  if (!entry || entry.importAtBoot) {
    return
  }

  let config: Promise<MiddlewaresConfig> | undefined
  const loadConfig = () => {
    if (!config) {
      const loading = deferredLoad(
        { kind: "middleware", target: absolutePath, file: absolutePath },
        async () => (await dynamicImport(absolutePath)).default
      )
      config = loading
      // A failed load is not remembered: the next request tries again
      loading.catch(() => {
        if (config === loading) {
          config = undefined
        }
      })
    }
    return config
  }

  const loadRoute = async (routeIndex: number) =>
    (await loadConfig()).routes![routeIndex]

  const routes = entry.routes.map((route, routeIndex) => {
    const middlewares = route.middlewareArity.map((arity, middlewareIndex) => {
      const delegate = async (...args: unknown[]) => {
        const real = (await loadRoute(routeIndex)).middlewares![
          middlewareIndex
        ] as Function
        return real(...args)
      }
      // Express tells error middlewares apart by their arity
      return arity === 4
        ? (err, req, res, next) => delegate(err, req, res, next)
        : (req, res, next) => delegate(req, res, next)
    })

    const standIn: Record<string, unknown> = {
      matcher:
        typeof route.matcher === "string"
          ? route.matcher
          : new RegExp(route.matcher.regexp, route.matcher.flags),
      methods: route.methods,
      policies: route.policies,
      bodyParser: route.bodyParser,
      middlewares,
    }

    if (route.additionalDataValidator) {
      standIn.additionalDataValidator = new DeferredSetting(
        async () => (await loadRoute(routeIndex)).additionalDataValidator
      )
    }

    if (route.audit === "deferred") {
      standIn.audit = new DeferredSetting(async () => {
        const audit = (await loadRoute(routeIndex)).audit
        return isObject(audit) ? audit : {}
      })
    } else if (route.audit !== undefined) {
      standIn.audit = route.audit
    }

    return standIn
  })

  const fileExports: Record<string, unknown> = { routes }

  if (entry.auditNamespaces) {
    fileExports.audit = { namespaces: entry.auditNamespaces }
  }

  if (entry.errorHandler) {
    const defaultErrorHandler = createErrorHandler()
    // Arity 4, so Express treats it as an error handler
    fileExports.errorHandler = (err, req, res, next) =>
      loadConfig().then(
        (loaded) =>
          typeof loaded.errorHandler === "function"
            ? loaded.errorHandler(err, req, res, next)
            : defaultErrorHandler(err, req, res, next),
        // Logged by deferredLoad: answer the original error as if the app had
        // no error handler
        () => defaultErrorHandler(err, req, res, next)
      )
  }

  return { default: fileExports }
}

/**
 * Exposes the API to scan a directory and load the `middleware.ts` file. This file contains
 * the configuration for certain global middlewares and core routes validators. Also, it may
 * contain custom middlewares.
 */
export class MiddlewareFileLoader {
  /**
   * Global error handler exported from the middleware file loader
   */
  #errorHandler?: MedusaErrorHandlerFunction

  /**
   * Middleware collected manually or by scanning directories
   */
  #middleware: MiddlewareDescriptor[] = []

  /**
   * Route matchers on which a custom additional data validator is
   * defined
   */
  #additionalDataValidatorRoutes: AdditionalDataValidatorRoute[] = []

  /**
   * Route matchers on which a custom body parser config is used
   */
  #bodyParserConfigRoutes: BodyParserConfigRoute[] = []

  /**
   * Route matchers on which an audit setting is defined, in the order the
   * source directories were scanned
   */
  #auditConfigRoutes: AuditConfigRoute[] = []

  /**
   * The `audit.namespaces` of every middleware file
   */
  #auditNamespaces: string[] = []

  /**
   * Processes the middleware file and returns the middleware and the
   * routes config exported by it.
   */
  async #processMiddlewareFile(absolutePath: string): Promise<void> {
    const middlewareExports =
      middlewareExportsFromBuildManifest(absolutePath) ??
      (await dynamicImport(absolutePath))

    if (isFileSkipped(middlewareExports)) {
      return
    }

    const middlewareConfig = middlewareExports.default
    if (!middlewareConfig) {
      logger.warn(
        `No middleware configuration found in ${absolutePath}. Skipping middleware configuration.`
      )
      return
    }

    const routes = middlewareConfig.routes as MiddlewaresConfig["routes"]
    if (!routes || !Array.isArray(routes)) {
      logger.warn(
        `Invalid default export found in ${absolutePath}. Make sure to use "defineMiddlewares" function and export its output.`
      )
      return
    }

    const result = routes.reduce<{
      bodyParserConfigRoutes: BodyParserConfigRoute[]
      additionalDataValidatorRoutes: AdditionalDataValidatorRoute[]
      auditConfigRoutes: AuditConfigRoute[]
      middleware: MiddlewareDescriptor[]
    }>(
      (result, route) => {
        if (!route.matcher) {
          throw new Error(
            `Middleware is missing a \`matcher\` field. The 'matcher' field is required when applying middleware. ${JSON.stringify(
              route,
              null,
              2
            )}`
          )
        }

        /**
         * The matcher can be a string or a regular expression.
         * A regular expression must be preserved as-is so that it can be passed
         * to Express directly. Stringifying it (e.g. via `String(regexp)`) turns
         * it into its literal source (`/^\/admin$/`), which Express then compiles
         * as a string path that matches no request, silently disabling the
         * middleware.
         */
        const matcher =
          route.matcher instanceof RegExp
            ? route.matcher
            : String(route.matcher)

        if (route.bodyParser !== undefined) {
          let methods = route.methods || [...HTTP_METHODS]
          if (methods.includes("ALL")) {
            methods = [...HTTP_METHODS]
          }

          logger.debug(
            `using custom bodyparser config on matcher ${methods}:${route.matcher}`
          )

          result.bodyParserConfigRoutes.push({
            matcher: matcher,
            methods,
            config: route.bodyParser,
          })
        }

        if (route.additionalDataValidator !== undefined) {
          let methods = route.methods || [...HTTP_METHODS]
          if (methods.includes("ALL")) {
            methods = [...HTTP_METHODS]
          }

          logger.debug(
            `assigning additionalData validator on matcher ${methods}:${route.matcher}`
          )

          const schema: unknown = route.additionalDataValidator
          result.additionalDataValidatorRoutes.push(
            DeferredSetting.isDeferredSetting(schema)
              ? {
                  matcher: matcher,
                  methods,
                  deferredValidator: new DeferredSetting(async () =>
                    z.object((await schema.load()) as ZodRawShape).nullish()
                  ),
                }
              : {
                  matcher: matcher,
                  methods,
                  schema: route.additionalDataValidator,
                  validator: z.object(route.additionalDataValidator).nullish(),
                }
          )
        }

        if (route.audit !== undefined) {
          let methods: MiddlewareVerb[] = route.methods || [...HTTP_METHODS]
          if (methods.includes("ALL") || methods.includes("USE")) {
            methods = [...HTTP_METHODS]
          }

          result.auditConfigRoutes.push({
            matcher: matcher,
            methods,
            config: route.audit,
          })
        }

        route.middlewares?.forEach((middleware) => {
          result.middleware.push({
            handler: middleware,
            matcher: matcher,
            methods: route.methods,
          })
        })

        return result
      },
      {
        bodyParserConfigRoutes: [],
        additionalDataValidatorRoutes: [],
        auditConfigRoutes: [],
        middleware: [],
      }
    )

    const errorHandler =
      middlewareConfig.errorHandler as MiddlewaresConfig["errorHandler"]

    if (errorHandler) {
      this.#errorHandler = errorHandler
    }
    this.#middleware = this.#middleware.concat(result.middleware)
    this.#bodyParserConfigRoutes = this.#bodyParserConfigRoutes.concat(
      result.bodyParserConfigRoutes
    )
    this.#additionalDataValidatorRoutes =
      this.#additionalDataValidatorRoutes.concat(
        result.additionalDataValidatorRoutes
      )
    this.#auditConfigRoutes = this.#auditConfigRoutes.concat(
      result.auditConfigRoutes
    )

    const auditNamespaces = (
      middlewareConfig.audit as MiddlewaresConfig["audit"]
    )?.namespaces
    if (auditNamespaces !== undefined) {
      if (
        !Array.isArray(auditNamespaces) ||
        auditNamespaces.some((namespace) => typeof namespace !== "string")
      ) {
        throw new Error(
          `Invalid audit namespaces in ${absolutePath}. "audit.namespaces" must be an array of paths, such as ["/v1"].`
        )
      }
      this.#auditNamespaces = this.#auditNamespaces.concat(auditNamespaces)
    }
  }

  /**
   * Scans a given directory for the "middleware.ts" or "middleware.js" files and
   * imports them for reading the registered middleware and configuration for
   * existing routes/middleware.
   */
  async scanDir(sourceDir: string) {
    const fs = new FileSystem(sourceDir)
    if (await fs.exists(`${MIDDLEWARE_FILE_NAME}.ts`)) {
      await this.#processMiddlewareFile(
        join(sourceDir, `${MIDDLEWARE_FILE_NAME}.ts`)
      )
    } else if (await fs.exists(`${MIDDLEWARE_FILE_NAME}.js`)) {
      await this.#processMiddlewareFile(
        join(sourceDir, `${MIDDLEWARE_FILE_NAME}.js`)
      )
    }
  }

  /**
   * Returns the globally registered error handler (if any)
   */
  getErrorHandler() {
    return this.#errorHandler
  }

  /**
   * Returns a collection of registered middleware
   */
  getMiddlewares() {
    return this.#middleware
  }

  /**
   * Returns routes that have bodyparser config on them
   */
  getBodyParserConfigRoutes() {
    return this.#bodyParserConfigRoutes
  }

  /**
   * Returns routes that have additional validator configured
   * on them
   */
  getAdditionalDataValidatorRoutes() {
    return this.#additionalDataValidatorRoutes
  }

  /**
   * Returns one route per matcher and method that has an audit setting. When
   * several source directories set the same matcher and method, the one scanned
   * last wins, and two objects are shallow-merged.
   */
  getAuditConfigRoutes() {
    return mergeAuditConfigRoutes(this.#auditConfigRoutes)
  }

  /**
   * Returns the `audit.namespaces` of every middleware file
   */
  getAuditNamespaces() {
    return [...new Set(this.#auditNamespaces)]
  }
}
