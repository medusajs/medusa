import type { Secret, SignOptions, VerifyOptions } from "jsonwebtoken"
import {
  ExternalModuleDeclaration,
  InternalModuleDeclaration,
} from "../modules-sdk"

import type { RedisClientOptions } from "redis"

import { ConnectionOptions } from "node:tls"
import type { InlineConfig } from "vite" with { "resolution-mode": "import" }
import type { Logger } from "../logger"

/**
 * Registry for module options types. Modules can augment this interface
 * using declaration merging to provide typed options in defineConfig.
 *
 * @example
 * ```ts
 * // In @medusajs/translation module:
 * declare module "@medusajs/types" {
 *   interface ModuleOptions {
 *     "@medusajs/translation": {
 *       entities?: { type: string; fields: string[] }[]
 *     }
 *   }
 * }
 * ```
 */
export interface ModuleOptions {}

/**
 * @interface
 *
 * Admin dashboard configurations.
 */
export interface AdminOptions {
  /**
   * Whether to disable the admin dashboard. If set to `true`, the admin dashboard is disabled,
   * in both development and production environments. The default value is `false`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     disable: process.env.ADMIN_DISABLED === "true" ||
   *       false
   *   },
   *   // ...
   * })
   * ```
   */
  disable?: boolean

  /**
   * The path to the admin dashboard. The default value is `/app`.
   *
   * The value cannot be one of the reserved paths:
   * - `/admin`
   * - `/store`
   * - `/auth`
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     path: process.env.ADMIN_PATH || `/app`,
   *   },
   *   // ...
   * })
   * ```
   */
  path: `/${string}`

  /**
   * The URL of your Medusa application. Defaults to the browser origin. This is useful to set when running the admin on a separate domain.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     backendUrl: process.env.MEDUSA_BACKEND_URL ||
   *       "http://localhost:9000"
   *   },
   *   // ...
   * })
   * ```
   */
  backendUrl?: string

  /**
   * The URL of your Medusa storefront application. This will help generate links from the admin
   * to provide to customers to complete any processes
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     storefrontUrl: process.env.MEDUSA_STOREFRONT_URL ||
   *       "http://localhost:9000"
   *   },
   *   // ...
   * })
   * ```
   */
  storefrontUrl?: string

  /**
   * The directory where the admin build is output. This is where the build process places the generated files.
   * The default value is `./build`.
   */
  outDir?: string

  /**
   * Configure the Vite configuration for the admin dashboard. This function receives the default Vite configuration
   * and returns the modified configuration. The default value is `undefined`.
   *
   * @privateRemarks TODO Add example
   */
  vite?: (config: InlineConfig) => InlineConfig

  /**
   * The maximum file size for media uploads in bytes. The default value is `1048576` (1MB).
   * Set to `Infinity` to disable the file size limit.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     maxUploadFileSize: 10 * 1024 * 1024, // 10MB
   *   },
   *   // ...
   * })
   * ```
   */
  maxUploadFileSize?: number

  /**
   * Headers added to the admin dashboard's HTML page in production. A header set here replaces
   * the one the application sets on every response, for example the `Content-Security-Policy`
   * and `X-Frame-Options` headers from `projectConfig.http.securityHeaders`, so include
   * `frame-ancestors` in a `Content-Security-Policy` set here. Headers not set here keep the values
   * from `projectConfig.http.securityHeaders`. Header names are case-insensitive. The headers aren't set by the
   * development server, nor on the dashboard's static files or any other route. By default, none are added.
   *
   * Admin customizations that load scripts from other origins need those origins in the policy's `script-src`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     htmlHeaders: {
   *       "Content-Security-Policy":
   *         "frame-ancestors 'self'; script-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'",
   *       "Referrer-Policy": "strict-origin-when-cross-origin",
   *     },
   *   },
   *   // ...
   * })
   * ```
   */
  htmlHeaders?: Record<string, string>
}

/**
 * @interface
 *
 * Options to pass to `express-session`.
 */
export type SessionOptions = {
  /**
   * The name of the session ID cookie to set in the response (and read from in the request). The default value is `connect.sid`.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#name) for more details.
   */
  name?: string
  /**
   * Whether the session should be saved back to the session store, even if the session was never modified during the request. The default value is `true`.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#resave) for more details.
   */
  resave?: boolean
  /**
   * Whether the session identifier cookie should be force-set on every response. The default value is `false`.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#rolling) for more details.
   */
  rolling?: boolean
  /**
   * Whether a session that is "uninitialized" is forced to be saved to the store. The default value is `true`.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#saveUninitialized) for more details.
   */
  saveUninitialized?: boolean
  /**
   * The secret to sign the session ID cookie. By default, the value of `http.cookieSecret` is used.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#secret) for details.
   */
  secret?: string
  /**
   * Used when calculating the `Expires` `Set-Cookie` attribute of cookies. By default, its value is `10 * 60 * 60 * 1000`.
   * Refer to [express-session’s documentation](https://www.npmjs.com/package/express-session#cookiemaxage) for details.
   */
  ttl?: number

  /**
   * Specify the options for storing session data to dynamoDB. Make
   * sure to install the following dependencies first.
   *
   * - @aws-sdk/client-dynamodb@^3.218.0
   * - connect-dynamodb@^3.0.5
   */
  dynamodbOptions?: {
    clientOptions?: {
      endpoint?: string
    }
    table?: string
    /** Defaults to 'sess:' */
    prefix?: string
    /** Defaults to 'id' */
    hashKey?: string
    readCapacityUnits?: number
    writeCapacityUnits?: number
    specialKeys?: {
      name: string
      type: string
    }[]
    skipThrowMissingSpecialKeys?: boolean
    /**
     * Disable initialization.
     * Useful if the table already exists or if you want to skip existence checks in a serverless environment such as AWS Lambda.
     */
    initialized?: boolean
  }
}

/**
 * @interface
 *
 * Cookie options used when setting cookies in the HTTP layer.
 */
export type CookieOptions = Record<string, any> & {
  /**
   * Whether the cookie should only be sent over HTTPS connections.
   */
  secure?: boolean
  /**
   * The `SameSite` attribute of the cookie, controlling cross-site request behavior.
   */
  sameSite?: "lax" | "strict" | "none"
  /**
   * The maximum age of the cookie in milliseconds.
   */
  maxAge?: number
  /**
   * Whether the cookie is accessible only via HTTP(S) and not JavaScript.
   */
  httpOnly?: boolean
  /**
   * The priority of the cookie as defined in RFC 8030.
   */
  priority?: "low" | "medium" | "high"
  /**
   * The domain for which the cookie is valid.
   */
  domain?: string
  /**
   * The URL path for which the cookie is valid.
   */
  path?: string
  /**
   * Whether the cookie should be signed.
   */
  signed?: boolean
}

/**
 * @interface
 *
 * HTTP compression configurations.
 */
export type HttpCompressionOptions = {
  /**
   * Whether HTTP compression is enabled. By default, it's `false`.
   */
  enabled?: boolean
  /**
   * The level of zlib compression to apply to responses. A higher level will result in better compression but will take longer to complete.
   * A lower level will result in less compression but will be much faster. The default value is `6`.
   */
  level?: number
  /**
   * How much memory should be allocated to the internal compression state. It's an integer in the range of 1 (minimum level) and 9 (maximum level).
   * The default value is `8`.
   */
  memLevel?: number
  /**
   * The minimum response body size that compression is applied on. Its value can be the number of bytes or any string accepted by the
   * [bytes](https://www.npmjs.com/package/bytes) module. The default value is `1024`.
   */
  threshold?: number | string
}

/**
 * @interface
 *
 * Security headers set on every HTTP response, including the Medusa Admin.
 */
export type HttpSecurityHeadersOptions = {
  /**
   * Whether the security headers are set. By default, it's `true`.
   */
  enabled?: boolean
  /**
   * The sources allowed to embed the Medusa application in an iframe, set in the
   * `Content-Security-Policy: frame-ancestors` header. By default, it's `["'self'"]`.
   * When set, the `X-Frame-Options` header isn't sent, since it can't allow other origins.
   */
  frameAncestors?: string[]
}

/**
 * @interface
 *
 * Additional CORS configurations applied to the `/admin`, `/store`, and `/auth` API Routes.
 */
export type HttpCorsOptions = {
  /**
   * How long, in seconds, browsers can cache the response of a preflight request, set in the `Access-Control-Max-Age` header.
   */
  maxAge?: number
  /**
   * The response headers exposed to the browser, set in the `Access-Control-Expose-Headers` header.
   */
  exposedHeaders?: string | string[]
  /**
   * The request headers allowed in cross-origin requests, set in the `Access-Control-Allow-Headers` header.
   */
  allowedHeaders?: string | string[]
  /**
   * The HTTP methods allowed in cross-origin requests, set in the `Access-Control-Allow-Methods` header.
   */
  methods?: string | string[]
}

/**
 * @interface
 *
 * Medusa Cloud configurations.
 */
export type MedusaCloudOptions = {
  /**
   * The environment handle of the Medusa Cloud environment.
   */
  environmentHandle?: string
  /**
   * The API key used to access Medusa Cloud services.
   */
  apiKey?: string
  /**
   * The webhook secret used to verify webhooks.
   */
  webhookSecret?: string
  /**
   * The endpoint of the Medusa Cloud payment service.
   */
  paymentsEndpoint?: string
  /**
   * The handles of the Medusa Payments accounts available to the environment. A payment
   * provider is registered for each, with the ID `medusa-payments_{handle}`.
   */
  paymentAccounts?: string[]
  /**
   * The endpoint of the Medusa Cloud email service.
   */
  emailsEndpoint?: string
  /**
   * The endpoint of the Medusa Cloud search service.
   */
  searchEndpoint?: string
  /**
   * Whether the Search Module fills indexes when the application starts. Set to `false`
   * with `MEDUSA_CLOUD_SEARCH_SEED_ON_START=false`, for example on preview environments.
   */
  searchSeedOnStart?: boolean
  /**
   * The endpoint of the Medusa Cloud audit log service. In Medusa Cloud, the Audit Module
   * is added by default when this is set and the license covers the `audit` feature.
   */
  auditEndpoint?: string
  /**
   * The authorization endpoint of the Medusa Cloud OAuth service.
   */
  oauthAuthorizeEndpoint?: string
  /**
   * The token endpoint of the Medusa Cloud OAuth token service.
   */
  oauthTokenEndpoint?: string
  /**
   * The callback URL for the Medusa Cloud OAuth service. If not provided, it will be set to `${AdminOptions.backendUrl}/auth/user/cloud/callback`.
   */
  oauthCallbackUrl?: string
  /**
   * Whether the Medusa Cloud OAuth service is disabled.
   */
  oauthDisabled?: boolean
  /**
   * The JWKS URI for the Medusa Cloud OAuth service. This is used to verify the JWT tokens issued by the Medusa Cloud OAuth service.
   * If not provided, an error is thrown when trying to use the Medusa Cloud OAuth service.
   *
   * @since 2.16.0
   */
  oauthJwksUri?: string
  /**
   * The expected `aud` claim of id_tokens issued by the Medusa Cloud OAuth service.
   * If not provided, an error is thrown when trying to use the Medusa Cloud OAuth service.
   *
   * @since 2.16.0
   */
  oauthAudience?: string
  /**
   * The client secret sent to the Medusa Cloud OAuth token endpoint. If not provided, `apiKey` is used.
   */
  oauthClientSecret?: string
  /**
   * The OTLP endpoint Medusa Cloud receives traces at. When it's set, `registerOtel` also exports
   * spans to Medusa Cloud, next to the application's own exporter. Set from
   * `MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT` while `MEDUSA_CLOUD_TRACING=true`.
   */
  tracesEndpoint?: string
  /**
   * The service name of the spans exported to Medusa Cloud.
   */
  tracesServiceName?: string
  /**
   * The resource attributes added to the spans exported to Medusa Cloud.
   */
  tracesResourceAttributes?: Record<string, string>
  /**
   * The ratio, from `0` to `1`, of traces exported to Medusa Cloud. Defaults to `1`.
   */
  tracesSampleRatio?: number
}

/**
 * @interface
 *
 * Essential configurations related to the Medusa application, such as database and CORS configurations.
 */
export type ProjectConfigOptions = {
  /**
   * The name of the database to connect to. If the name is specified in `databaseUrl`, then you don't have to use this configuration.
   *
   * Make sure to create the PostgreSQL database before using it. You can check how to create a database in
   * [PostgreSQL's documentation](https://www.postgresql.org/docs/current/sql-createdatabase.html).
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     databaseName: process.env.DATABASE_NAME ||
   *       "medusa-store",
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  databaseName?: string

  /**
   * The PostgreSQL connection URL of the database, which is of the following format:
   *
   * ```bash
   * postgres://[user][:password]@[host][:port]/[dbname]
   * ```
   *
   * Where:
   *
   * - `[user]`: (required) your PostgreSQL username. If not specified, the system's username is used by default. The database user that you use must have create privileges. If you're using the `postgres` superuser, then it should have these privileges by default. Otherwise, make sure to grant your user create privileges. You can learn how to do that in [PostgreSQL's documentation](https://www.postgresql.org/docs/current/ddl-priv.html).
   * - `[:password]`: an optional password for the user. When provided, make sure to put `:` before the password.
   * - `[host]`: (required) your PostgreSQL host. When run locally, it should be `localhost`.
   * - `[:port]`: an optional port that the PostgreSQL server is listening on. By default, it's `5432`. When provided, make sure to put `:` before the port.
   * - `[dbname]`: (required) the name of the database.
   *
   * You can learn more about the connection URL format in [PostgreSQL’s documentation](https://www.postgresql.org/docs/current/libpq-connect.html).
   *
   * @example
   * For example, set the following database URL in your environment variables:
   *
   * ```bash
   * DATABASE_URL=postgres://postgres@localhost/medusa-store
   * ```
   *
   * Then, use the value in `medusa-config.ts`:
   *
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     databaseUrl: process.env.DATABASE_URL,
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  databaseUrl?: string

  /**
   * The database schema to connect to. This is not required to provide if you’re using the default schema, which is `public`.
   *
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     databaseSchema: process.env.DATABASE_SCHEMA ||
   *       "custom",
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  databaseSchema?: string

  /**
   * This configuration specifies whether database messages should be logged.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     databaseLogging: false
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  databaseLogging?: boolean

  /**
   * This configuration is used to pass additional options to the database connection. You can pass any configuration. For example, pass the
   * `ssl` property that enables support for TLS/SSL connections.
   *
   * This is useful for production databases, which can be supported by setting the `rejectUnauthorized` attribute of `ssl` object to `false`.
   * During development, it’s recommended not to pass this option.
   *
   * :::note
   *
   * If your database doesn't support SSL, such as a PostgreSQL Docker container, add `?sslmode=disable` to the end of the database URL to disable SSL.
   * Don't add it when your database requires SSL, since it overrides the `ssl` option.
   *
   * :::
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     databaseDriverOptions: process.env.NODE_ENV !== "development" ?
   *       { connection: { ssl: { rejectUnauthorized: false } } } : {}
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  databaseDriverOptions?: Record<string, unknown> & {
    connection?: {
      /**
       * Configure support for TLS/SSL connection
       */
      ssl?: boolean | ConnectionOptions
    }
  }

  /**
   * This configuration specifies the connection URL to Redis to store the Medusa server's session.
   *
   * :::note
   *
   * You must first have Redis installed. You can refer to [Redis's installation guide](https://redis.io/docs/getting-started/installation/).
   *
   * :::
   *
   * The Redis connection URL has the following format:
   *
   * ```bash
   * redis[s]://[[username][:password]@][host][:port][/db-number]
   * ```
   *
   * For a local Redis installation, the connection URL should be `redis://localhost:6379` unless you’ve made any changes to the Redis configuration during installation.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     redisUrl: process.env.REDIS_URL ||
   *       "redis://localhost:6379",
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  redisUrl?: string

  /**
   * This configuration defines a prefix on all keys stored in Redis for the Medusa server's session. The default value is `sess:`.
   *
   * If this configuration option is provided, it is prepended to `sess:`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     redisPrefix: process.env.REDIS_URL || "medusa:",
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  redisPrefix?: string

  /**
   * This configuration defines options to pass to `redis` (node-redis) for the Redis connection used to store the Medusa server's session. Refer to [node-redis's client configuration documentation](https://github.com/redis/node-redis/blob/master/docs/client-configuration.md)
   * for the list of available options. The connection URL is always taken from `redisUrl`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     redisOptions: {
   *       name: process.env.REDIS_CONNECTION_NAME ||
   *         "medusa",
   *     }
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  redisOptions?: Omit<RedisClientOptions, "url">

  /**
   * This configuration defines additional options to pass to [express-session](https://www.npmjs.com/package/express-session), which is used to store the Medusa server's session.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     sessionOptions: {
   *       name: process.env.SESSION_NAME || "custom",
   *     }
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  sessionOptions?: SessionOptions

  /**
   * Additional cookie options to apply when setting cookies in the HTTP layer.
   */
  cookieOptions?: CookieOptions

  /**
   * Configure the number of staged jobs that are polled from the database. Default is `1000`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     jobsBatchSize: 100
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   *
   * @ignore
   *
   * @privateRemarks
   * Couldn't find any use for this option.
   */
  jobsBatchSize?: number

  /**
   * Configure the application's worker mode.
   *
   * Workers are processes running separately from the main application. They're useful for executing long-running or resource-heavy tasks in the background, such as importing products.
   *
   * With a worker, these tasks are offloaded to a separate process. So, they won't affect the performance of the main application.
   *
   * ![Diagram showcasing how the server and worker work together](https://res.cloudinary.com/dza7lstvk/image/upload/fl_lossy/f_auto/r_16/ar_16:9,c_pad/v1/Medusa%20Book/medusa-worker_klkbch.jpg?_a=BATFJtAA0)
   *
   * Medusa has three runtime modes:
   *
   * - Use `shared` to run the application in a single process.
   * - Use `worker` to run the a worker process only.
   * - Use `server` to run the application server only.
   *
   * In production, it's recommended to deploy two instances:
   *
   * 1. One having the `workerMode` configuration set to `server`.
   * 2. Another having the `workerMode` configuration set to `worker`.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     workerMode: process.env.WORKER_MODE || "shared"
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  workerMode?: "shared" | "worker" | "server"

  /**
   * This property configures the application's http-specific settings.
   *
   * @example
   * ```js title="medusa-config.ts"
   * module.exports = defineConfig({
   *   projectConfig: {
   *     http: {
   *       cookieSecret: "supersecret",
   *       compression: {
   *         // ...
   *       }
   *     }
   *     // ...
   *   },
   *   // ...
   * })
   * ```
   */
  http: {
    /**
     * A random string used to create authentication tokens in the http layer. Although this configuration option is not required, it’s highly recommended to set it for better security.
     *
     * In a development environment, if this option is not set the default secret is `supersecret`. However, in production, if this configuration is not set, an
     * error is thrown and the application crashes.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       jwtSecret: "supersecret",
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    jwtSecret?: Secret

    /**
     * The public key used to verify the JWT token in combination with the JWT secret and the JWT options.
     * Only used when the JWT secret is a secret key for asymetric validation.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       jwtPublicKey: "public-key"
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    jwtPublicKey?: Secret

    /**
     * Options for the JWT token when using asymetric signing private/public key. Will be used for validation if `jwtVerifyOptions` is not provided.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       jwtOptions: {
     *         algorithm: "RS256",
     *         expiresIn: "1h",
     *         issuer: "medusa",
     *         keyid: "medusa",
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    jwtOptions?: SignOptions

    /**
     * Options for the JWT token when using asymetric validation private/public key.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       jwtVerifyOptions: {
     *         // ...
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    jwtVerifyOptions?: VerifyOptions

    /**
     * The expiration time for the JWT token. Its format is based off the [ms package](https://github.com/vercel/ms).
     *
     * If not provided, the default value is `24h`.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       jwtExpiresIn: "2d"
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    jwtExpiresIn?: string
    /**
     * A random string used to create cookie tokens in the http layer. Although this configuration option is not required, it’s highly recommended to set it for better security.
     *
     * In a development environment, if this option is not set, the default secret is `supersecret`. However, in production, if this configuration is not set, an error is thrown and
     * the application crashes.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       cookieSecret: "supersecret"
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    cookieSecret?: string
    /**
     * The Medusa application's API Routes are protected by Cross-Origin Resource Sharing (CORS). So, only allowed URLs or URLs matching a specified pattern can send requests to the backend’s API Routes.
     *
     * `cors` is a string used to specify the accepted URLs or patterns for API Routes starting with `/auth`. It can either be one accepted origin, or a comma-separated list of accepted origins.
     *
     * Every origin in that list must either be:
     *
     * 1. A URL. For example, `http://localhost:7001`. The URL must not end with a backslash;
     * 2. Or a regular expression pattern that can match more than one origin. For example, `.example.com`. The regex pattern that Medusa tests for is `^([\/~@;%#'])(.*?)\1([gimsuy]*)$`.
     *
     * @example
     * Some example values of common use cases:
     *
     * ```bash
     * # Allow different ports locally starting with 700
     * AUTH_CORS=/http:\/\/localhost:700\d+$/
     *
     * # Allow any origin ending with vercel.app. For example, admin.vercel.app
     * AUTH_CORS=/vercel\.app$/
     *
     * # Allow all HTTP requests
     * AUTH_CORS=/http:\/\/.+/
     * ```
     *
     * Then, set the configuration in `medusa-config.ts`:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       authCors: process.env.AUTH_CORS
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     *
     * If you’re adding the value directly within `medusa-config.ts`, make sure to add an extra escaping `/` for every backslash in the pattern. For example:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       authCors: "/http:\\/\\/localhost:700\\d+$/",
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    authCors: string
    /**
     * The allowed origins for the `/rbac` API Routes. Defaults to `adminCors`, since the Medusa Admin dashboard consumes these routes.
     *
     * Set it when another client, such as a custom dashboard for a non-`user` actor type, calls the `/rbac` routes from a different origin.
     * Accepts the same format as `adminCors`.
     *
     * When set, it replaces `adminCors` for the `/rbac` routes rather than extending it. If the Medusa Admin dashboard
     * also uses the `/rbac` routes, include its origin as well.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       rbacCors: process.env.RBAC_CORS
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    rbacCors?: string
    /**
     * Additional CORS configurations applied to the `/admin`, `/store`, and `/auth` API Routes, on top of the
     * allowed origins set in `adminCors`, `storeCors`, and `authCors`.
     *
     * For example, set `maxAge` so browsers cache preflight responses.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       corsOptions: {
     *         maxAge: 7200,
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    corsOptions?: HttpCorsOptions
    /**
     *
     * Configure HTTP compression from the application layer. If you have access to the HTTP server, the recommended approach would be to enable it there.
     * However, some platforms don't offer access to the HTTP layer and in those cases, this is a good alternative.
     *
     * If you enable HTTP compression and you want to disable it for specific API Routes, you can pass in the request header `"x-no-compression": true`.
     * Learn more in the [API Reference](https://docs.medusajs.com/api/store/http-compression).
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       compression: {
     *         enabled: true,
     *         level: 6,
     *         memLevel: 8,
     *         threshold: 1024
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    compression?: HttpCompressionOptions
    /**
     * Configure the security headers set on every response, including the Medusa Admin:
     * `X-Content-Type-Options`, `X-Frame-Options`, and `Content-Security-Policy: frame-ancestors`.
     *
     * For example, allow a dashboard on another domain to embed the Medusa Admin in an iframe.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       securityHeaders: {
     *         frameAncestors: ["'self'", "https://dashboard.example.com"],
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    securityHeaders?: HttpSecurityHeadersOptions
    /**
     * The Medusa application's API Routes are protected by Cross-Origin Resource Sharing (CORS). So, only allowed URLs or URLs matching a specified pattern can send requests to the backend’s API Routes.
     *
     * `store_cors` is a string used to specify the accepted URLs or patterns for store API Routes. It can either be one accepted origin, or a comma-separated list of accepted origins.
     *
     * Every origin in that list must either be:
     *
     * 1. A URL. For example, `http://localhost:8000`. The URL must not end with a backslash;
     * 2. Or a regular expression pattern that can match more than one origin. For example, `.example.com`. The regex pattern that the backend tests for is `^([\/~@;%#'])(.*?)\1([gimsuy]*)$`.
     *
     * @example
     * Some example values of common use cases:
     *
     * ```bash
     * # Allow different ports locally starting with 800
     * STORE_CORS=/http:\/\/localhost:800\d+$/
     *
     * # Allow any origin ending with vercel.app. For example, storefront.vercel.app
     * STORE_CORS=/vercel\.app$/
     *
     * # Allow all HTTP requests
     * STORE_CORS=/http:\/\/.+/
     * ```
     *
     * Then, set the configuration in `medusa-config.ts`:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       storeCors: process.env.STORE_CORS,
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     *
     * If you’re adding the value directly within `medusa-config.ts`, make sure to add an extra escaping `/` for every backslash in the pattern. For example:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       storeCors: "/vercel\\.app$/",
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    storeCors: string

    /**
     * The Medusa application's API Routes are protected by Cross-Origin Resource Sharing (CORS). So, only allowed URLs or URLs matching a specified pattern can send requests to the backend’s API Routes.
     *
     * `admin_cors` is a string used to specify the accepted URLs or patterns for admin API Routes. It can either be one accepted origin, or a comma-separated list of accepted origins.
     *
     * Every origin in that list must either be:
     *
     * 1. A URL. For example, `http://localhost:7001`. The URL must not end with a backslash;
     * 2. Or a regular expression pattern that can match more than one origin. For example, `.example.com`. The regex pattern that the backend tests for is `^([\/~@;%#'])(.*?)\1([gimsuy]*)$`.
     *
     * @example
     * Some example values of common use cases:
     *
     * ```bash
     * # Allow different ports locally starting with 700
     * ADMIN_CORS=/http:\/\/localhost:700\d+$/
     *
     * # Allow any origin ending with vercel.app. For example, admin.vercel.app
     * ADMIN_CORS=/vercel\.app$/
     *
     * # Allow all HTTP requests
     * ADMIN_CORS=/http:\/\/.+/
     * ```
     *
     * Then, set the configuration in `medusa-config.ts`:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       adminCors: process.env.ADMIN_CORS,
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     *
     * If you’re adding the value directly within `medusa-config.ts`, make sure to add an extra escaping `/` for every backslash in the pattern. For example:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       adminCors: "/vercel\\.app$/",
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    adminCors: string

    /**
     * This configuration specifies the supported authentication providers per actor type (such as `user`, `customer`, or any custom actors).
     * For example, you only want to allow SSO logins for `users`, while you want to allow email/password logins for `customers` to the storefront.
     *
     * `authMethodsPerActor` is a map where the actor type (eg. 'user') is the key, and the value is an array of supported auth provider IDs.
     *
     * @example
     * Some example values of common use cases:
     *
     * Then, set the configuration in `medusa-config.ts`:
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       authMethodsPerActor: {
     *         user: ["email"],
     *         customer: ["emailpass", "google"]
     *       }
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    authMethodsPerActor?: Record<string, string[]>

    /**
     * This configuration specifies the required verification types per actor type (such as `user`, `customer`, or any custom actors).
     * For example, you only want to require email verification for `customers` when authenticating with emailpass, or phone number verification for `users` when authenticating with phone-auth.
     *
     * `authVerificationsPerActor` is a map where the actor type (eg. 'user') is the key, and the value is an array of objects with the following properties:
     * - `entity_type`: The type of entity being verified. For example, `email` or `phone_number`.
     * - `auth_provider`: The provider that requires the verification. For example, `emailpass` or `phone-auth`.
     * - `hide_existing_identities`: (optional, since v2.18.0) Whether registering and logging in with this provider hide whether an identity
     *   already exists. When `true`:
     *   - `POST /auth/{actor_type}/{auth_provider}/register` answers `200 { verification_required: true }` without a token, whether or not
     *     the identity exists. A new identity gets a verification requested (the `auth.verification_requested` event, with `code_provider`
     *     defaulting to `token`). For an existing one, the `auth.registration_with_existing_identity` event is emitted instead, so you can
     *     tell its owner, for example with links to log in or reset the password.
     *   - Logging in to an identity whose verification isn't confirmed fails like a wrong password. Once the verification is confirmed, the
     *     login returns a token, without an actor when the identity doesn't have one yet, also when `requireActorAssociation` is set for the provider.
     *     The client then creates the actor with it.
     *   - Registering again with the same password requests a new verification, so it doubles as "resend the link".
     *
     *   The provider must set `existingEntityId` in its `register` response when the identity exists, as `emailpass` does.
     *
     * @example
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       authVerificationsPerActor: {
     *         // No verifications required for users
     *         user: [],
     *         // Email verification required for customers using emailpass, but if they use google auth no need to verify
     *         customer: [
     *           { entity_type: "email", auth_provider: "emailpass" },
     *         ],
     *         // Or, so that registering doesn't reveal which emails have an account:
     *         // customer: [
     *         //   { entity_type: "email", auth_provider: "emailpass", hide_existing_identities: true },
     *         // ],
     *       },
     *     }
     *     // ...
     *   },
     *   // ...
     * ```
     */
    authVerificationsPerActor?: Record<
      string,
      {
        entity_type: string
        auth_provider: string
        hide_existing_identities?: boolean
        code_provider?: string
      }[]
    >

    /**
     * This configuration specifies the auth providers that only authenticate auth identities already associated with an actor of the
     * requested actor type. For example, you want to refuse logging in to `/auth/user/emailpass` with a customer's credentials.
     *
     * `requireActorAssociation` is a map where the auth provider ID (eg. `emailpass`) is the key, and the value is a boolean indicating whether
     * the association is required. An auth identity is associated with an actor type when its `app_metadata` has the `{actor_type}_id` property.
     * This only applies to authentication, so registering a new auth identity still works.
     *
     * By default, when the option isn't set for a provider, an auth identity can authenticate as any actor type, for example to allow an admin user
     * to create a customer account with the same email.
     *
     * @example
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       requireActorAssociation: {
     *         emailpass: true,
     *       },
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    requireActorAssociation?: Record<string, boolean>
    /**
     * Specifies the fields that can't be selected in the response unless specified in the allowed query config.
     * This is useful to restrict sensitive fields from being exposed in the API.
     *
     * @example
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       restrictedFields: {
     *         store: ["order", "orders"],
     *       }
     *     }
     * ```
     */
    restrictedFields?: {
      store?: string[]
      /* admin?: string[]*/
    }

    /**
     * The maximum number of relations that can be expanded in a single request to a Store API route.
     * For example, requesting `variants.options.values` expands three relations.
     *
     * Routes can override this limit through their query configuration's `storeRelationsLimit` property.
     *
     * The default value is `3`.
     *
     * @since v2.20.0
     *
     * @example
     *
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       storeRelationsLimit: 4,
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    storeRelationsLimit?: number

    /**
     * The actor types that are allowed to authenticate against the `/rbac` API routes.
     * Requests authenticated as any other actor type are rejected with a 401.
     *
     * Defaults to `["user"]`. Pass `["*"]` to allow every authenticated actor type.
     *
     * @example
     * ```js title="medusa-config.ts"
     * module.exports = defineConfig({
     *   projectConfig: {
     *     http: {
     *       rbacActorTypes: ["user", "custom_actor"],
     *     }
     *     // ...
     *   },
     *   // ...
     * })
     * ```
     */
    rbacActorTypes?: string[]
  }

  /**
   * This property holds configurations for running in Medusa Cloud.
   * It gets automatically populated in the cloud, and is not needed outside of it.
   */
  cloud?: MedusaCloudOptions
}

/**
 * @interface
 *
 * The configurations for your Medusa application are set in `medusa-config.ts` located in the root of your Medusa project. The configurations include configurations for database, modules, and more.
 *
 * :::note
 *
 * Some Medusa configurations are set through environment variables, which you can find in [this documentation](https://docs.medusajs.com/learn/fundamentals/environment-variables#predefined-medusa-environment-variables).
 *
 * :::
 *
 * `medusa-config.ts` exports the value returned by the `defineConfig` utility function imported from `@medusajs/framework/utils`.
 *
 * `defineConfig` accepts as a parameter an object with the following properties:
 *
 * - {@link ConfigModule.projectConfig | projectConfig} (required): An object that holds general configurations related to the Medusa application, such as database or CORS configurations.
 * - {@link ConfigModule.plugins | plugins}: An array of strings or objects that hold the configurations of the plugins installed in the Medusa application.
 * - {@link ConfigModule.admin | admin}: An object that holds admin-related configurations.
 * - {@link ConfigModule.modules | modules}: An object that configures the Medusa application's modules.
 * - {@link ConfigModule.featureFlags | featureFlags}: An object that enables or disables features guarded by a feature flag.
 *
 * For example:
 *
 * ```ts title="medusa-config.ts"
 * module.exports = defineConfig({
 *   projectConfig: {
 *     // ...
 *   },
 *   admin: {
 *     // ...
 *   },
 *   modules: {
 *     // ...
 *   },
 *   featureFlags: {
 *     // ...
 *   }
 * })
 * ```
 *
 * ---
 *
 * ## Environment Variables
 *
 * It's highly recommended to store the values of configurations in environment variables, then reference them within `medusa-config.ts`.
 *
 * During development, you can set your environment variables in the `.env` file at the root of your Medusa application project. In production,
 * setting the environment variables depends on the hosting provider.
 *
 * ---
 */
export type ConfigModule = {
  /**
   * This property holds essential configurations related to the Medusa application, such as database, CORS configurations and Logger.
   */
  projectConfig: ProjectConfigOptions

  /**
   * This property holds configurations for the Medusa Admin dashboard.
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = defineConfig({
   *   admin: {
   *     backendUrl: process.env.MEDUSA_BACKEND_URL ||
   *       "http://localhost:9000"
   *   },
   *   // ...
   * })
   * ```
   */
  admin: AdminOptions

  /**
   * Options for bundled builds (`medusa build --bundle`). Ignored by builds without `--bundle`.
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = defineConfig({
   *   bundle: {
   *     include: ["src/templates/**\/*.html"],
   *     external: ["lightningcss"],
   *   },
   *   // ...
   * })
   * ```
   */
  bundle?: {
    /**
     * Files to ship with the bundle, as paths or globs relative to the project root. Use it for files the app reads
     * from a path computed at run time (e.g. a template picked by name), which the build can't find on its own.
     * Each file is copied to where the bundle looks for it, including files of installed packages
     * (e.g. `node_modules/some-package/data/**`). Patterns can't leave the project root.
     */
    include?: string[]
    /**
     * Names of packages to keep out of the bundle, for packages that break when compiled into it, such as ones that
     * locate a platform binary or their own files at run time. Each one is copied whole next to the bundle, with its installed
     * dependencies (optional ones included), and loaded from disk, so it gets none of the bundle's boot benefit.
     * Only package names, not paths or subpaths. A package that isn't installed is skipped with a warning.
     *
     * @example
     * ```ts title="medusa-config.ts"
     * module.exports = defineConfig({
     *   bundle: {
     *     external: ["lightningcss", "@scope/package"],
     *   },
     * })
     * ```
     */
    external?: string[]
  }

  /**
   * On your Medusa server, you can use [Plugins](https://docs.medusajs.com/learn/fundamentals/plugins) to add re-usable Medusa customizations. Plugins
   * can include modules, workflows, API Routes, and other customizations. Plugins are available starting from [Medusa v2.3.0](https://github.com/medusajs/medusa/releases/tag/v2.3.0).
   *
   * Aside from installing the plugin with NPM, you need to pass the plugin you installed into the `plugins` array defined in `medusa-config.ts`.
   *
   * The items in the array can either be:
   *
   * - A string, which is the name of the plugin's package as specified in the plugin's `package.json` file. You can pass a plugin as a string if it doesn’t require any options.
   * - An object having the following properties:
   *     - `resolve`: The name of the plugin's package as specified in the plugin's `package.json` file.
   *     - `options`: An object that includes options to be passed to the modules within the plugin. Learn more in [this documentation](https://docs.medusajs.com/learn/fundamentals/modules/options).
   *
   * Learn how to create a plugin in [this documentation](https://docs.medusajs.com/learn/fundamentals/plugins/create).
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = {
   *   plugins: [
   *     `medusa-my-plugin-1`,
   *     {
   *       resolve: `medusa-my-plugin`,
   *       options: {
   *         apiKey: process.env.MY_API_KEY ||
   *           `test`,
   *       },
   *     },
   *     // ...
   *   ],
   *   // ...
   * }
   * ```
   */
  plugins: (
    | {
        /**
         * The name of the plugin's package as specified in the plugin's `package.json` file.
         */
        resolve: string
        /**
         * An object that includes options to be passed to the modules within the plugin.
         * Learn more in [this documentation](https://docs.medusajs.com/learn/fundamentals/modules/options).
         */
        options: Record<string, unknown>
      }
    | string
  )[]

  /**
   * This property holds all custom modules installed in your Medusa application.
   *
   * :::note
   *
   * Medusa's Commerce Modules are configured by default, so only
   * add them to this property if you're changing their configurations or adding providers to a module.
   *
   * :::
   *
   * `modules` is an array of objects, each holding a module's registration configurations. Each object has the following properties:
   *
   * 1. `resolve`: a string indicating the path to the module relative to `src`, or the module's NPM package name. For example, `./modules/my-module`.
   * 2. `options`: (optional) an object indicating the options to pass to the module.
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = defineConfig({
   *   modules: [
   *     {
   *       resolve: "./modules/hello"
   *     }
   *   ]
   *   // ...
   * })
   * ```
   */
  modules?: Record<
    string,
    boolean | Partial<InternalModuleDeclaration | ExternalModuleDeclaration>
  >

  /**
   * Some features in the Medusa application are guarded by a feature flag. This ensures constant shipping of new features while maintaining the engine’s stability.
   *
   * You can enable a feature in your application by enabling its feature flag. Feature flags are enabled through either environment
   * variables or through this configuration property exported in `medusa-config.ts`.
   *
   * The `featureFlags`'s value is an object. Its properties are the names of the feature flags, and their value is a boolean indicating whether the feature flag is enabled.
   *
   * You can find available feature flags and their key name [here](https://github.com/medusajs/medusa/tree/develop/packages/medusa/src/feature-flags).
   *
   * @example
   * ```ts title="medusa-config.ts"
   * module.exports = defineConfig({
   *   featureFlags: {
   *     analytics: true,
   *     // ...
   *   }
   *   // ...
   * })
   * ```
   *
   * :::note
   *
   * After enabling a feature flag, make sure to run migrations as it may require making changes to the database.
   *
   * :::
   */
  featureFlags: Record<string, boolean | string | Record<string, boolean>>

  /**
   * The Logger instance to be used by the application.
   */
  logger?: Logger
}

type ExternalModuleDeclarationOverride = ExternalModuleDeclaration & {
  /**
   * key to be used to identify the module, if not provided, it will be inferred from the module joiner config service name.
   */
  key: string
  /**
   * By default, modules are enabled, if provided as true, this will disable the module entirely.
   */
  disable?: boolean
}

type ModuleConfigForResolve<R extends string> = R extends keyof ModuleOptions
  ? {
      resolve: R
      key?: string
      disable?: boolean
      options?: ModuleOptions[R]
    } & Partial<Omit<InternalModuleDeclaration, "options" | "resolve">>
  : {
      resolve?: string
      key?: string
      disable?: boolean
      options?: object
    } & Partial<Omit<InternalModuleDeclaration, "options" | "resolve">>

/**
 * Generates a union of typed module configs for all known modules in the ModuleOptions registry.
 * This distributes over all keys in ModuleOptions to create specific config types for each.
 */
type KnownModuleConfigs = ModuleConfigForResolve<keyof ModuleOptions & string>

/**
 * Generic module config for modules not registered in ModuleOptions.
 */
type GenericModuleConfig = ModuleConfigForResolve<string & {}>

/**
 * Modules accepted by the defineConfig function.
 * Automatically infers options type for known modules registered in ModuleOptions.
 */
export type InputConfigModules = (
  KnownModuleConfigs | GenericModuleConfig | ExternalModuleDeclarationOverride
)[]

/**
 * Base configuration type without modules
 */
type InputConfigBase = Partial<
  Omit<ConfigModule, "admin" | "modules"> & {
    admin?: Partial<ConfigModule["admin"]>
  }
>

/**
 * Configuration with array-based modules (recommended)
 */
export type InputConfigWithArrayModules = InputConfigBase & {
  modules?: InputConfigModules
}

/**
 * Configuration with object-based modules (deprecated)
 * @deprecated Use array-based modules instead
 */
export type InputConfigWithObjectModules = InputConfigBase & {
  modules?: ConfigModule["modules"]
}

/**
 * The configuration accepted by the "defineConfig" helper
 */
export type InputConfig =
  InputConfigWithArrayModules | InputConfigWithObjectModules

type PluginAdminDetails = {
  type: "local" | "package"
  resolve: string
}

/**
 * @interface
 *
 * Resolved details of a plugin loaded by the Medusa application.
 */
export type PluginDetails = {
  /**
   * The path to the plugin's package or directory.
   */
  resolve: string
  /**
   * The plugin's name as inferred from its package.
   */
  name: string
  /**
   * A unique identifier for the plugin instance.
   */
  id: string
  /**
   * The options passed to the plugin.
   */
  options: Record<string, unknown>
  /**
   * The plugin's version as specified in its `package.json`.
   */
  version: string
  /**
   * Admin dashboard details for the plugin, if any.
   */
  admin?: PluginAdminDetails
  /**
   * Module configurations provided by the plugin.
   */
  modules?: InputConfigModules
}
