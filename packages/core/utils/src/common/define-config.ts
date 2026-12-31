import {
  AdminOptions,
  ConfigModule,
  InputConfig,
  InputConfigModules,
  InputConfigWithArrayModules,
  InputConfigWithObjectModules,
  InternalModuleDeclaration,
  MedusaCloudOptions,
} from "@medusajs/types"
import {
  LEGACY_WORKFLOW_ENGINE_PACKAGE_NAMES,
  MODULE_PACKAGE_NAMES,
  Modules,
  POSTGRES_EVENT_BUS_MODULE_PACKAGE_NAME,
  REVERSED_MODULE_PACKAGE_NAMES,
  TEMPORARY_REDIS_MODULE_PACKAGE_NAMES,
  WORKFLOW_ENGINE_V2_FLAG,
  WORKFLOWS_MODULE_PACKAGE_NAME,
} from "../modules-sdk"
import { LicenseFeature, loadLicense } from "../license"
import { isObject } from "./is-object"
import { isProduction } from "./is-production"
import { isString } from "./is-string"
import { normalizeImportPathWithSource } from "./normalize-import-path-with-source"
import { resolveExports } from "./resolve-exports"
import { resolveFromProject } from "./resolve-from-project"
import { tryConvertToNumber } from "./try-convert-to-number"
import { isWorkflowEngineV2Enabled } from "../feature-flags/workflow-engine-v2"

const MEDUSA_CLOUD_EXECUTION_CONTEXT = "medusa-cloud"
const DEFAULT_SECRET = "supersecret"
const MEDUSA_CLOUD_SEARCH_URL = "https://search.medusajs.cloud"
const MEDUSA_CLOUD_PAYMENTS_URL = "https://pay.medusajs.cloud"
// With a Medusa OIDC token, the token names the environment, so these
// services default to Medusa Cloud's hostnames, which route by its region
const MEDUSA_OIDC_DEFAULT_PAYMENT_ACCOUNT = "default"

const hasMedusaOidcToken = () =>
  !!(process.env.MEDUSA_OIDC_TOKEN_FILE || process.env.MEDUSA_OIDC_TOKEN)

const medusaCloudSearchEndpoint = () =>
  process.env.MEDUSA_CLOUD_SEARCH_ENDPOINT ||
  (hasMedusaOidcToken() ? MEDUSA_CLOUD_SEARCH_URL : undefined)

const medusaCloudPaymentsEndpoint = () =>
  process.env.MEDUSA_CLOUD_PAYMENTS_ENDPOINT ||
  (hasMedusaOidcToken() ? MEDUSA_CLOUD_PAYMENTS_URL : undefined)

const medusaCloudPaymentAccounts = () => {
  const accounts = process.env.MEDUSA_CLOUD_PAYMENT_ACCOUNTS?.split(",")
    .map((handle) => handle.trim())
    .filter(Boolean)
  return !accounts?.length && hasMedusaOidcToken()
    ? [MEDUSA_OIDC_DEFAULT_PAYMENT_ACCOUNT]
    : accounts
}

const medusaCloudTracesResourceAttributes = () => {
  const attributes: Record<string, string> = {}
  for (const pair of (
    process.env.MEDUSA_CLOUD_OTEL_RESOURCE_ATTRIBUTES ?? ""
  ).split(",")) {
    const [key, ...value] = pair.split("=")
    if (key?.trim() && value.length) {
      attributes[key.trim()] = value.join("=").trim()
    }
  }
  return Object.keys(attributes).length ? attributes : undefined
}

/**
 * Returns the secret to use for signing tokens/cookies. In production
 * environments we never fall back to the hardcoded `DEFAULT_SECRET` since
 * it is publicly known and would allow forging tokens. The caller is
 * expected to surface a proper error downstream when the returned value
 * is `undefined` in production.
 */
function resolveEnvSecret(envValue: string | undefined): string | undefined {
  if (envValue) {
    return envValue
  }

  if (isProduction()) {
    return undefined
  }

  return DEFAULT_SECRET
}
const DEFAULT_ADMIN_URL = "/"
const DEFAULT_USER_AUTH_METHODS = ["emailpass"]
const DEFAULT_STORE_CORS = "http://localhost:8000"
const DEFAULT_DATABASE_URL = "postgres://localhost/medusa-starter-default"
const DEFAULT_ADMIN_CORS =
  "http://localhost:7000,http://localhost:7001,http://localhost:5173"

/**
 * The actor types allowed on the "/rbac" API routes. Defaults to "user" only,
 * so that existing applications keep the behaviour of the previously
 * admin-only RBAC routes. Applications opt other actors in explicitly.
 */
export const DEFAULT_RBAC_ACTOR_TYPES = ["user"]

export const DEFAULT_STORE_RESTRICTED_FIELDS = [
  "order",
  "orders",
  /* "customer",
  "customers",
  "payment_collection",
  "payment_collections"*/
]

/**
 * The "defineConfig" helper can be used to define the configuration
 * of a medusa application.
 *
 * The helper under the hood merges your config with a set of defaults to
 * make an application work seamlessly, but still provide you the ability
 * to override configuration as needed.
 */
export function defineConfig(config?: InputConfigWithArrayModules): ConfigModule
/**
 * @deprecated Use array-based modules configuration instead
 */
export function defineConfig(
  config?: InputConfigWithObjectModules
): ConfigModule
export function defineConfig(config: InputConfig = {}): ConfigModule {
  const options = {
    isCloud: process.env.EXECUTION_CONTEXT === MEDUSA_CLOUD_EXECUTION_CONTEXT,
  }

  const projectConfig = normalizeProjectConfig(config.projectConfig, options)
  const adminConfig = normalizeAdminConfig(config.admin)
  const projectDir = process.cwd()
  const modules = resolveModules(
    config.modules,
    options,
    config.projectConfig,
    projectDir,
    projectConfig?.cloud,
    isWorkflowEngineV2Enabled(config.featureFlags ?? {})
  )
  applyCloudOptionsToModules(modules, projectConfig?.cloud, adminConfig)
  const plugins = resolvePlugins(config.plugins)

  return {
    projectConfig,
    featureFlags: (config.featureFlags ?? {}) as ConfigModule["featureFlags"],
    admin: adminConfig,
    ...(config.bundle && { bundle: config.bundle }),
    modules: modules,
    logger: config.logger,
    plugins,
  }
}

/**
 * Transforms an array of modules into an object. The last module will
 * take precedence in case of duplicate modules
 */
export function transformModules(
  modules: InputConfigModules,
  projectDir: string = process.cwd()
): Exclude<ConfigModule["modules"], undefined> {
  const remappedModules = modules.reduce((acc, moduleConfig) => {
    if (moduleConfig.scope === "external" && !moduleConfig.key) {
      throw new Error(
        "External modules configuration must have a 'key'. Please provide a key for the module."
      )
    }

    if ("disable" in moduleConfig && "key" in moduleConfig) {
      acc[moduleConfig.key!] = moduleConfig
    }

    // TODO: handle external modules later
    let serviceName: string = getKnownModuleName(moduleConfig) ?? ""
    delete moduleConfig.key

    if (!serviceName && "resolve" in moduleConfig) {
      if (!moduleConfig.resolve) {
        throw new Error(
          `Module must have a 'resolve' property in medusa-config.ts and it can't be empty. Please provide a module name or path for the module.`
        )
      }

      const resolution = isString(moduleConfig.resolve!)
        ? normalizeImportPathWithSource(
            moduleConfig.resolve as string,
            projectDir
          )
        : moduleConfig.resolve

      /**
       * Plugin modules are referenced by a bare specifier
       * ("<plugin>/.medusa/server/src/modules/<name>"), so they must be
       * resolved from the project directory. Otherwise the lookup starts in
       * whichever "node_modules" directory `@medusajs/utils` was hoisted into,
       * which in a workspace monorepo does not contain the plugin.
       */
      const moduleExport = isString(resolution)
        ? require(resolveFromProject(resolution, projectDir))
        : resolution

      const defaultExport = resolveExports(moduleExport).default

      const joinerConfig =
        typeof defaultExport.service.prototype.__joinerConfig === "function"
          ? (defaultExport.service.prototype.__joinerConfig() ?? {})
          : (defaultExport.service.prototype.__joinerConfig ?? {})

      serviceName = joinerConfig.serviceName

      if (!serviceName) {
        throw new Error(
          `Module ${moduleConfig.resolve} doesn't have a serviceName. Please provide a 'key' for the module or check the service joiner config.`
        )
      }
    }

    acc[serviceName] = moduleConfig

    return acc
  }, {})

  return remappedModules as Exclude<ConfigModule["modules"], undefined>
}

function getKnownModuleName(
  moduleConfig: InputConfigModules[number]
): string | undefined {
  if ("key" in moduleConfig && moduleConfig.key) {
    return moduleConfig.key
  }

  if (
    "resolve" in moduleConfig &&
    isString(moduleConfig.resolve!) &&
    REVERSED_MODULE_PACKAGE_NAMES[moduleConfig.resolve!]
  ) {
    return REVERSED_MODULE_PACKAGE_NAMES[moduleConfig.resolve!]
  }

  return undefined
}

function asRecord(value: unknown): Record<string, unknown> {
  return isObject(value) ? (value as Record<string, unknown>) : {}
}

function applyDefaultAuthMfaOptions(
  modules: InputConfigModules,
  defaultAuthModuleOptions: Record<string, unknown>
) {
  modules.forEach((moduleConfig) => {
    const moduleName = getKnownModuleName(moduleConfig)

    if (
      moduleName !== Modules.AUTH ||
      ("disable" in moduleConfig && moduleConfig.disable)
    ) {
      return
    }

    const options = asRecord(moduleConfig.options)
    const defaultMfaOptions = asRecord(defaultAuthModuleOptions.mfa)
    const mfaOptions = asRecord(options.mfa)

    moduleConfig.options = {
      ...options,
      mfa: {
        ...defaultMfaOptions,
        ...mfaOptions,
        encryption_key:
          mfaOptions.encryption_key ?? defaultMfaOptions.encryption_key,
      },
    }
  })
}

function resolvePlugins(
  configPlugins: InputConfig["plugins"]
): ConfigModule["plugins"] {
  const defaultPlugins: Map<string, ConfigModule["plugins"][number]> = new Map([
    [
      "@medusajs/draft-order",
      { resolve: "@medusajs/draft-order", options: {} },
    ],
    [
      "@medusajs/cloud",
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: process.env.MEDUSA_CLOUD_API_URL,
          organizationId: process.env.MEDUSA_CLOUD_ORGANIZATION_ID,
          planHandle: process.env.MEDUSA_CLOUD_PLAN_HANDLE,
        },
      },
    ],
  ])

  if (configPlugins?.length) {
    configPlugins.forEach((plugin) => {
      if (typeof plugin === "string") {
        defaultPlugins.set(plugin, { resolve: plugin, options: {} })
      } else {
        defaultPlugins.set(plugin.resolve, plugin)
      }
    })
  }

  // The plugin's admin widgets and settings page can only be hidden by not loading it.
  const cloudPlugin = defaultPlugins.get("@medusajs/cloud")
  if (typeof cloudPlugin === "object" && cloudPlugin.options?.disabled) {
    defaultPlugins.delete("@medusajs/cloud")
  }

  return Array.from(defaultPlugins.values())
}

/**
 * The user API allow to use array of modules configuration. This method manage the loading of the
 * user modules along side the default modules and re map them to an object.
 *
 * @param configModules
 */
function resolveModules(
  configModules: InputConfig["modules"],
  { isCloud }: { isCloud: boolean },
  projectConfig: InputConfig["projectConfig"],
  projectDir: string = process.cwd(),
  cloudOptions?: MedusaCloudOptions,
  workflowEngineV2: boolean = false
): Exclude<ConfigModule["modules"], undefined> {
  const workflowEngine = workflowEngineV2
    ? WORKFLOWS_MODULE_PACKAGE_NAME
    : MODULE_PACKAGE_NAMES[Modules.WORKFLOW_ENGINE]

  const authMfaEncryptionKey = process.env.AUTH_MFA_ENCRYPTION_KEY
  const authModuleOptions = {
    mfa: {
      encryption_key: authMfaEncryptionKey,
    },
    providers: [
      {
        resolve: "@medusajs/medusa/auth-emailpass",
        id: "emailpass",
      },
    ],
  }

  const sharedModules = [
    { resolve: MODULE_PACKAGE_NAMES[Modules.STOCK_LOCATION] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.INVENTORY] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.PRODUCT] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.PRICING] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.PROMOTION] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.CUSTOMER] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.SALES_CHANNEL] },

    { resolve: MODULE_PACKAGE_NAMES[Modules.CART] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.REGION] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.API_KEY] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.STORE] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.TAX] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.CURRENCY] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.PAYMENT] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.ORDER] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.SETTINGS] },

    { resolve: MODULE_PACKAGE_NAMES[Modules.TRANSLATION] },

    {
      resolve: MODULE_PACKAGE_NAMES[Modules.AUTH],
      options: authModuleOptions,
    },
    {
      resolve: MODULE_PACKAGE_NAMES[Modules.USER],
      options: {
        jwt_secret:
          projectConfig?.http?.jwtSecret ??
          resolveEnvSecret(process.env.JWT_SECRET),
        jwt_options: projectConfig?.http?.jwtOptions,
        jwt_verify_options: projectConfig?.http?.jwtVerifyOptions,
        jwt_public_key: projectConfig?.http?.jwtPublicKey,
      },
    },
    {
      resolve: MODULE_PACKAGE_NAMES[Modules.FULFILLMENT],
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/fulfillment-manual",
            id: "manual",
          },
        ],
      },
    },
    {
      resolve: MODULE_PACKAGE_NAMES[Modules.NOTIFICATION],
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/notification-local",
            id: "local",
            options: {
              name: "Local Notification Provider",
              channels: ["feed"],
            },
          },
        ],
      },
    },
    // Self-hosted: native Postgres FTS. Cloud without a search endpoint: Lakebase.
    // Cloud with MEDUSA_CLOUD_SEARCH_ENDPOINT: search-medusa is the default
    // (registered from options.cloud, same pattern as notification cloud email
    // and Medusa Payments). Postgres stays registered so a provider switch can
    // drop the previous engine's indexes during `db:migrate`.
    {
      resolve: MODULE_PACKAGE_NAMES[Modules.SEARCH],
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/search-postgres",
            id: "postgres",
            options: { engine: isCloud ? "lakebase" : "native" },
          },
        ],
        ...(medusaCloudSearchEndpoint()
          ? { default_provider: "search-medusa" }
          : {}),
      },
    },
  ]

  const defaultModules = [
    ...sharedModules,
    { resolve: MODULE_PACKAGE_NAMES[Modules.CACHING] },
    { resolve: MODULE_PACKAGE_NAMES[Modules.EVENT_BUS] },
    { resolve: workflowEngine },
    { resolve: MODULE_PACKAGE_NAMES[Modules.LOCKING] },

    {
      resolve: MODULE_PACKAGE_NAMES[Modules.FILE],
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
          },
        ],
      },
    },
  ]

  const cloudModules: InputConfig["modules"] = [
    ...sharedModules,
    {
      resolve: MODULE_PACKAGE_NAMES[Modules.FILE],
      options: {
        providers: [
          {
            id: "s3",
            resolve: "@medusajs/medusa/file-s3",
            options: {
              authentication_method: "s3-iam-role",
              file_url: process.env.S3_FILE_URL,
              prefix: process.env.S3_PREFIX,
              region: process.env.S3_REGION,
              bucket: process.env.S3_BUCKET,
              endpoint: process.env.S3_ENDPOINT,
            },
          },
        ],
      },
    },
  ]

  if (process.env.REDIS_URL) {
    cloudModules.push(
      ...[
        workflowEngineV2
          ? {
              resolve: WORKFLOWS_MODULE_PACKAGE_NAME,
              options: {
                notifier: { type: "redis", url: process.env.REDIS_URL },
                // Cloud's database pooler supports protocol-level prepared
                // statements.
                preparedStatements: true,
              },
            }
          : {
              resolve:
                TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.WORKFLOW_ENGINE],
              options: {
                redis: { redisUrl: process.env.REDIS_URL },
              },
            },
        cloudEventBus(),
        {
          resolve: MODULE_PACKAGE_NAMES[Modules.LOCKING],
          options: {
            providers: [
              {
                id: "locking-redis",
                resolve: TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.LOCKING],
                is_default: true,
                options: {
                  redisUrl: process.env.REDIS_URL,
                },
              },
            ],
          },
        },
      ]
    )
  } else {
    cloudModules.push(
      ...[
        cloudEventBus(),
        { resolve: workflowEngine },
        { resolve: MODULE_PACKAGE_NAMES[Modules.LOCKING] },
      ]
    )
  }

  if (isLicensed(LicenseFeature.RBAC)) {
    cloudModules.push({ resolve: MODULE_PACKAGE_NAMES[Modules.RBAC] })
  }

  if (shouldAddCloudAuditModule(cloudOptions)) {
    cloudModules.push({ resolve: MODULE_PACKAGE_NAMES[Modules.AUDIT] })
  }

  const cachingRedisUrl = process.env.CACHE_REDIS_URL || process.env.REDIS_URL
  if (cachingRedisUrl) {
    cloudModules.push({
      resolve: MODULE_PACKAGE_NAMES[Modules.CACHING],
      options: {
        providers: [
          {
            id: "caching-redis",
            resolve: "@medusajs/medusa/caching-redis",
            is_default: true,
            options: {
              redisUrl: cachingRedisUrl,
            },
          },
        ],
      },
    })
  } else {
    cloudModules.push({ resolve: MODULE_PACKAGE_NAMES[Modules.CACHING] })
  }

  /**
   * The default set of modules to always use. The end user can swap
   * the modules by providing an alternate implementation via their
   * config. But they can never remove a module from this list.
   */
  const modules: InputConfig["modules"] = isCloud
    ? cloudModules
    : defaultModules

  /**
   * Backward compatibility for the old way of defining modules (object vs array)
   */
  if (configModules) {
    if (isObject(configModules)) {
      const modules_ = (configModules ??
        {}) as unknown as Required<ConfigModule>["modules"]

      Object.entries(modules_).forEach(([key, moduleConfig]) => {
        modules.push({
          key,
          ...(isObject(moduleConfig)
            ? moduleConfig
            : { disable: !moduleConfig }),
        } as InputConfigModules[number])
      })
    } else if (Array.isArray(configModules)) {
      const modules_ = (configModules ?? []) as InternalModuleDeclaration[]
      modules.push(...(modules_ as InputConfigModules))
    } else {
      throw new Error(
        "Invalid modules configuration. Should be an array or object."
      )
    }
  }

  applyDefaultAuthMfaOptions(modules, authModuleOptions)

  const resolvedModules = transformModules(
    workflowEngineV2 ? replaceLegacyWorkflowEngines(modules) : modules,
    projectDir
  )
  if (isCloud) {
    addRedisEventBusDrain(resolvedModules)
  }
  return resolvedModules
}

/**
 * The key of the Redis event bus registered to drain its queue after a switch
 * to another event bus.
 */
const REDIS_EVENT_BUS_DRAIN_KEY = "event_bus_redis_drain"

/**
 * The event bus on Cloud. `MEDUSA_CLOUD_EVENT_BUS` picks it, so the platform
 * can roll the Postgres event bus out: `postgres` or `redis`. Unset, it is
 * the Redis event bus when `REDIS_URL` is set, and the local one otherwise.
 */
function cloudEventBus(): InputConfigModules[number] {
  const choice = process.env.MEDUSA_CLOUD_EVENT_BUS
  if (choice === "postgres") {
    return { resolve: POSTGRES_EVENT_BUS_MODULE_PACKAGE_NAME }
  }
  if (choice && choice !== "redis") {
    console.warn(
      `MEDUSA_CLOUD_EVENT_BUS is "${choice}", which isn't an event bus: use "postgres" or "redis". Using the default event bus.`
    )
  }
  if (!process.env.REDIS_URL) {
    if (choice === "redis") {
      console.warn(
        `MEDUSA_CLOUD_EVENT_BUS is "redis", but REDIS_URL isn't set. Using the local event bus.`
      )
    }
    return { resolve: MODULE_PACKAGE_NAMES[Modules.EVENT_BUS] }
  }
  return {
    resolve: TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.EVENT_BUS],
    options: {
      redisUrl: process.env.REDIS_URL,
      workerOptions: { concurrency: 1 },
    },
  }
}

/**
 * On Cloud, with `MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE=redis`, a project that
 * switched from the Redis event bus to another one keeps the Redis event bus
 * registered in drain mode, delivering the events left in its queue with the
 * new event bus's subscribers for 10 minutes after each start. The platform
 * sets it for the switch, and removes it once the queue is drained.
 */
function addRedisEventBusDrain(
  modules: Exclude<ConfigModule["modules"], undefined>
) {
  const drainMode = process.env.MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE
  if (!drainMode) {
    return
  }
  if (drainMode !== "redis") {
    console.warn(
      `Unknown MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE "${drainMode}": only "redis" is supported. No event bus is drained.`
    )
    return
  }
  const eventBus = modules[Modules.EVENT_BUS]
  const resolve =
    isObject(eventBus) && "resolve" in eventBus ? eventBus.resolve : undefined
  if (
    !process.env.REDIS_URL ||
    resolve === TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.EVENT_BUS] ||
    resolve === "@medusajs/event-bus-redis" ||
    REDIS_EVENT_BUS_DRAIN_KEY in modules
  ) {
    return
  }

  modules[REDIS_EVENT_BUS_DRAIN_KEY] = {
    resolve: TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.EVENT_BUS],
    options: {
      redisUrl: process.env.REDIS_URL,
      workerOptions: { concurrency: 1 },
      drainOnly: true,
    },
  }
}

/**
 * With the "workflow_engine_v2" feature flag on, the in-memory and Redis
 * workflow engines are replaced by the workflows module. A Redis URL configured for the old engine is kept as the new
 * module's notifier; its queue and worker options have no equivalent.
 */
function replaceLegacyWorkflowEngines(
  modules: InputConfigModules
): InputConfigModules {
  return modules.map((moduleConfig) => {
    const resolve = "resolve" in moduleConfig ? moduleConfig.resolve : undefined
    if (
      !isString(resolve) ||
      !LEGACY_WORKFLOW_ENGINE_PACKAGE_NAMES.includes(resolve)
    ) {
      return moduleConfig
    }

    const options = asRecord(moduleConfig.options)
    const redis = asRecord(options.redis)
    const redisUrl = (redis.url ?? redis.redisUrl ?? options.url) as
      string | undefined
    const replacement = WORKFLOWS_MODULE_PACKAGE_NAME

    console.warn(
      `The "${WORKFLOW_ENGINE_V2_FLAG.key}" feature flag is on, so the workflow engine module "${resolve}" is replaced by "${replacement}". ` +
        (redisUrl
          ? "Its Redis URL is used to notify workers; its queue and worker options are ignored. "
          : "") +
        "It is used again when the flag is off."
    )
    const clientOptions = asRecord(redis.options ?? redis.redisOptions)
    if (redisUrl && Object.keys(clientOptions).length) {
      console.warn(
        `WARNING: the Redis client options of "${resolve}" (${Object.keys(
          clientOptions
        ).join(", ")}) are not kept. ` +
          "The workflows module connects to the same Redis URL without them, which can fail or skip settings such as TLS. " +
          'Set the workflows module\'s `notifier` option yourself, with a URL that carries what the connection needs (such as "rediss://" for TLS).'
      )
    }

    const { key } = moduleConfig as { key?: string }
    return {
      ...(key ? { key } : {}),
      resolve: replacement,
      options: redisUrl ? { notifier: { type: "redis", url: redisUrl } } : {},
    } as InputConfigModules[number]
  })
}

function normalizeProjectConfig(
  projectConfig: InputConfig["projectConfig"],
  { isCloud }: { isCloud: boolean }
): ConfigModule["projectConfig"] {
  const { http, redisOptions, sessionOptions, cloud, ...restOfProjectConfig } =
    projectConfig || {}

  const mergedCloudOptions: MedusaCloudOptions = {
    environmentHandle: process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE,
    apiKey: process.env.MEDUSA_CLOUD_API_KEY,
    webhookSecret: process.env.MEDUSA_CLOUD_WEBHOOK_SECRET,
    emailsEndpoint: process.env.MEDUSA_CLOUD_EMAILS_ENDPOINT,
    paymentsEndpoint: medusaCloudPaymentsEndpoint(),
    paymentAccounts: medusaCloudPaymentAccounts(),
    searchEndpoint: medusaCloudSearchEndpoint(),
    searchSeedOnStart:
      process.env.MEDUSA_CLOUD_SEARCH_SEED_ON_START === "false"
        ? false
        : undefined,
    auditEndpoint: process.env.MEDUSA_CLOUD_AUDIT_ENDPOINT,
    oauthAuthorizeEndpoint: process.env.MEDUSA_CLOUD_OAUTH_AUTHORIZE_ENDPOINT,
    oauthTokenEndpoint: process.env.MEDUSA_CLOUD_OAUTH_TOKEN_ENDPOINT,
    oauthCallbackUrl: process.env.MEDUSA_CLOUD_OAUTH_CALLBACK_URL,
    oauthDisabled:
      process.env.MEDUSA_CLOUD_OAUTH_DISABLED === "true" ? true : undefined,
    oauthJwksUri: process.env.MEDUSA_CLOUD_OAUTH_JWKS_ENDPOINT,
    oauthAudience: process.env.MEDUSA_CLOUD_OAUTH_AUDIENCE,
    oauthClientSecret: process.env.MEDUSA_CLOUD_OAUTH_CLIENT_SECRET,
    tracesEndpoint:
      process.env.MEDUSA_CLOUD_TRACING === "true"
        ? process.env.MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT || undefined
        : undefined,
    tracesServiceName: process.env.MEDUSA_CLOUD_OTEL_SERVICE_NAME,
    tracesResourceAttributes: medusaCloudTracesResourceAttributes(),
    tracesSampleRatio: process.env.MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG
      ? Number(process.env.MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG)
      : undefined,
    ...cloud,
  }
  const hasCloudOptions = Object.values(mergedCloudOptions).some(
    (value) => value !== undefined
  )

  /**
   * The defaults to use for the project config. They are shallow merged
   * with the user defined config.
   */
  const config = {
    ...(isCloud ? { redisUrl: process.env.REDIS_URL } : {}),
    databaseUrl: process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS || DEFAULT_STORE_CORS,
      adminCors: process.env.ADMIN_CORS || DEFAULT_ADMIN_CORS,
      authCors: process.env.AUTH_CORS || DEFAULT_ADMIN_CORS,
      jwtSecret: resolveEnvSecret(process.env.JWT_SECRET),
      jwtPublicKey: process.env.JWT_PUBLIC_KEY,
      cookieSecret: resolveEnvSecret(process.env.COOKIE_SECRET),
      restrictedFields: {
        store: DEFAULT_STORE_RESTRICTED_FIELDS,
      },
      rbacActorTypes: DEFAULT_RBAC_ACTOR_TYPES,
      ...http,
    },
    redisOptions: {
      ...redisOptions,
      socket: {
        reconnectStrategy(retries) {
          /**
           * Exponentially increase delay with every retry
           * attempt. Max to 4s
           */
          const delay = Math.min(Math.pow(2, retries) * 50, 4000)

          /**
           * Add a random jitter to not choke the server when multiple
           * clients are retrying at the same time
           */
          const jitter = Math.floor(Math.random() * 200)
          return delay + jitter
        },
        ...redisOptions?.socket,
      },
      commandOptions: {
        timeout: 60 * 1000,
        ...redisOptions?.commandOptions,
      },
    },
    sessionOptions: {
      ...(isCloud && process.env.SESSION_STORE === "dynamodb"
        ? {
            dynamodbOptions: {
              prefix: process.env.DYNAMO_DB_SESSIONS_PREFIX ?? "sess:",
              hashKey: process.env.DYNAMO_DB_SESSIONS_HASH_KEY ?? "id",
              initialized: process.env.DYNAMO_DB_SESSIONS_CREATE_TABLE
                ? false
                : true,
              table: process.env.DYNAMO_DB_SESSIONS_TABLE ?? "medusa-sessions",
              readCapacityUnits: tryConvertToNumber(
                process.env.DYNAMO_DB_SESSIONS_READ_UNITS,
                5
              ),
              writeCapacityUnits: tryConvertToNumber(
                process.env.DYNAMO_DB_SESSIONS_WRITE_UNITS,
                5
              ),
              skipThrowMissingSpecialKeys: true,
            },
          }
        : {}),
      ...sessionOptions,
    },
    // If there are no cloud options, we better don't pollute the project config for people not using the cloud
    ...(hasCloudOptions ? { cloud: mergedCloudOptions } : {}),
    ...restOfProjectConfig,
  } satisfies ConfigModule["projectConfig"]

  config.http.authMethodsPerActor = {
    ...config.http.authMethodsPerActor,
    user: config.http.authMethodsPerActor?.user ?? DEFAULT_USER_AUTH_METHODS,
  }

  if (
    isCloud &&
    !mergedCloudOptions.oauthDisabled &&
    mergedCloudOptions.oauthAuthorizeEndpoint &&
    mergedCloudOptions.oauthTokenEndpoint
  ) {
    const userAuthMethods = config.http.authMethodsPerActor?.user ?? [
      "emailpass",
    ]
    config.http.authMethodsPerActor = {
      ...config.http.authMethodsPerActor,
      user: userAuthMethods.concat("cloud"),
    }
  }

  return config
}

function normalizeAdminConfig(
  adminConfig: InputConfig["admin"]
): ConfigModule["admin"] {
  /**
   * The defaults to use for the admin config.  They are shallow merged
   * with the user defined config
   */
  return {
    backendUrl: process.env.MEDUSA_BACKEND_URL || DEFAULT_ADMIN_URL,
    path: "/app",
    maxUploadFileSize: 1024 * 1024, // 1MB default
    ...adminConfig,
  }
}

function applyCloudOptionsToModules(
  modules: Exclude<ConfigModule["modules"], undefined>,
  config?: MedusaCloudOptions,
  adminConfig?: AdminOptions
) {
  if (!config) {
    return
  }

  for (const name in modules) {
    const module = modules[name]
    if (typeof module !== "object") {
      continue
    }

    switch (name) {
      case Modules.NOTIFICATION:
        module.options = {
          cloud: {
            api_key: config.apiKey,
            endpoint: config.emailsEndpoint,
            environment_handle: config.environmentHandle,
          },
          ...(module.options ?? {}),
        }
        break
      case Modules.PAYMENT:
        module.options = {
          cloud: {
            api_key: config.apiKey,
            webhook_secret: config.webhookSecret,
            endpoint: config.paymentsEndpoint,
            payment_accounts: config.paymentAccounts,
            environment_handle: config.environmentHandle,
          },
          ...(module.options ?? {}),
        }
        break
      case Modules.SEARCH:
        module.options = {
          // An endpoint with its own credentials, like local search's, takes the place of the shared ones, which the
          // provider refuses alongside it.
          cloud: hasUrlCredentials(config.searchEndpoint)
            ? { endpoint: config.searchEndpoint }
            : {
                api_key: config.apiKey,
                endpoint: config.searchEndpoint,
                environment_handle: config.environmentHandle,
              },
          ...(config.searchSeedOnStart === false
            ? { seed_on_start: false }
            : {}),
          ...(module.options ?? {}),
        }
        break
      case Modules.AUDIT:
        module.options = {
          cloud: {
            api_key: config.apiKey,
            endpoint: config.auditEndpoint,
            environment_handle: config.environmentHandle,
          },
          ...(module.options ?? {}),
        }
        break
      case Modules.AUTH:
        let callbackUrl = config.oauthCallbackUrl
        if (!callbackUrl && adminConfig?.backendUrl) {
          callbackUrl = `${adminConfig?.backendUrl}${adminConfig?.path}/login?auth_provider=cloud`
        }
        module.options = {
          cloud: {
            oauth_authorize_endpoint: config.oauthAuthorizeEndpoint,
            oauth_token_endpoint: config.oauthTokenEndpoint,
            oauth_jwks_uri: config.oauthJwksUri,
            oauth_audience: config.oauthAudience,
            oauth_client_secret: config.oauthClientSecret,
            environment_handle: config.environmentHandle,
            api_key: config.apiKey,
            callback_url: callbackUrl,
            disabled: config.oauthDisabled,
          },
          ...(module.options ?? {}),
        }
        break
      default:
        break
    }
  }
}

function hasUrlCredentials(url?: string): boolean {
  if (!url) {
    return false
  }

  try {
    const { username, password } = new URL(url)
    return !!(username || password)
  } catch {
    return false
  }
}

/**
 * Licensed modules refuse to boot without their feature, so on Cloud they're
 * only a default when the license covers it.
 */
function isLicensed(feature: LicenseFeature): boolean {
  return !!loadLicense()?.features.includes(feature)
}

/**
 * The Cloud provider throws without an endpoint, or with an API key but no
 * environment handle, so those are required on top of the license. Without a
 * key it sends a Medusa OIDC token.
 */
function shouldAddCloudAuditModule(cloud?: MedusaCloudOptions): boolean {
  if (!cloud?.auditEndpoint || (cloud.apiKey && !cloud.environmentHandle)) {
    return false
  }

  return isLicensed(LicenseFeature.AUDIT)
}
