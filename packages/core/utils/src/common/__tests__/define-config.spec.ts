import { generateKeyPairSync, sign } from "crypto"
import path from "path"
import { Modules } from "../../modules-sdk"
import { defineConfig } from "../define-config"

const FIXTURES_ROOT = path.resolve(__dirname, "../__fixtures__")

expect.addSnapshotSerializer({
  test: (val) => typeof val === "string" && val.startsWith(FIXTURES_ROOT),
  serialize: (val: string) => `"<fixtures>${val.slice(FIXTURES_ROOT.length)}"`,
})

describe("defineConfig", function () {
  const CLOUD_ENV_VARS = [
    "MEDUSA_CLOUD_ENVIRONMENT_HANDLE",
    "MEDUSA_CLOUD_API_KEY",
    "MEDUSA_CLOUD_WEBHOOK_SECRET",
    "MEDUSA_CLOUD_EMAILS_ENDPOINT",
    "MEDUSA_CLOUD_PAYMENTS_ENDPOINT",
    "MEDUSA_CLOUD_SEARCH_ENDPOINT",
    "MEDUSA_CLOUD_SEARCH_SEED_ON_START",
    "MEDUSA_CLOUD_AUDIT_ENDPOINT",
    "MEDUSA_CLOUD_OAUTH_AUTHORIZE_ENDPOINT",
    "MEDUSA_CLOUD_OAUTH_TOKEN_ENDPOINT",
    "MEDUSA_CLOUD_OAUTH_CALLBACK_URL",
    "MEDUSA_CLOUD_OAUTH_DISABLED",
    "MEDUSA_CLOUD_OAUTH_JWKS_ENDPOINT",
    "MEDUSA_CLOUD_OAUTH_AUDIENCE",
    "MEDUSA_CLOUD_OAUTH_CLIENT_SECRET",
    "MEDUSA_CLOUD_TRACING",
    "MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT",
    "MEDUSA_CLOUD_OTEL_SERVICE_NAME",
    "MEDUSA_CLOUD_OTEL_RESOURCE_ATTRIBUTES",
    "MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG",
    "MEDUSA_OIDC_TOKEN",
    "MEDUSA_OIDC_TOKEN_FILE",
  ]
  const savedCloudEnv: Record<string, string | undefined> = {}

  beforeEach(() => {
    CLOUD_ENV_VARS.forEach((key) => {
      savedCloudEnv[key] = process.env[key]
      delete process.env[key]
    })
  })

  afterEach(() => {
    CLOUD_ENV_VARS.forEach((key) => {
      if (savedCloudEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = savedCloudEnv[key]
      }
    })
  })

  it("should merge empty config with the defaults", function () {
    expect(defineConfig()).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should include auth mfa encryption key when configured", function () {
    const originalEnv = { ...process.env }
    process.env.AUTH_MFA_ENCRYPTION_KEY = "test-mfa-key"

    let config!: ReturnType<typeof defineConfig>
    try {
      config = defineConfig()
    } finally {
      process.env = { ...originalEnv }
    }

    expect(config.modules?.[Modules.AUTH]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          mfa: {
            encryption_key: "test-mfa-key",
          },
        }),
      })
    )
  })

  it("should include auth mfa encryption key when auth options are customized", function () {
    const originalEnv = { ...process.env }
    process.env.AUTH_MFA_ENCRYPTION_KEY = "test-mfa-key"

    let config!: ReturnType<typeof defineConfig>
    try {
      config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/auth",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/auth-emailpass",
                  id: "emailpass",
                  options: {
                    require_verification: true,
                  },
                },
              ],
            },
          },
        ],
      })
    } finally {
      process.env = { ...originalEnv }
    }

    expect(config.modules?.[Modules.AUTH]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          mfa: {
            encryption_key: "test-mfa-key",
          },
          providers: [
            {
              resolve: "@medusajs/medusa/auth-emailpass",
              id: "emailpass",
              options: {
                require_verification: true,
              },
            },
          ],
        }),
      })
    )
  })

  it("should include auth mfa encryption key when object-style auth options are customized", function () {
    const originalEnv = { ...process.env }
    process.env.AUTH_MFA_ENCRYPTION_KEY = "test-mfa-key"

    let config!: ReturnType<typeof defineConfig>
    try {
      config = defineConfig({
        modules: {
          auth: {
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/auth-emailpass",
                  id: "emailpass",
                  options: {
                    require_verification: true,
                  },
                },
              ],
            },
          },
        },
      })
    } finally {
      process.env = { ...originalEnv }
    }

    expect(config.modules?.[Modules.AUTH]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          mfa: {
            encryption_key: "test-mfa-key",
          },
          providers: [
            {
              resolve: "@medusajs/medusa/auth-emailpass",
              id: "emailpass",
              options: {
                require_verification: true,
              },
            },
          ],
        }),
      })
    )
  })

  it("should preserve custom auth mfa encryption key", function () {
    const originalEnv = { ...process.env }
    process.env.AUTH_MFA_ENCRYPTION_KEY = "test-mfa-key"

    let config!: ReturnType<typeof defineConfig>
    try {
      config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/auth",
            options: {
              mfa: {
                encryption_key: "custom-mfa-key",
                challenge_ttl_seconds: 600,
              },
            },
          },
        ],
      })
    } finally {
      process.env = { ...originalEnv }
    }

    expect(config.modules?.[Modules.AUTH]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          mfa: {
            encryption_key: "custom-mfa-key",
            challenge_ttl_seconds: 600,
          },
        }),
      })
    )
  })

  it("should merge custom modules", function () {
    expect(
      defineConfig({
        modules: {
          GithubModuleService: {
            resolve: "./modules/github",
          },
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "GithubModuleService": {
            "resolve": "./modules/github",
          },
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should merge custom modules when an array is provided", function () {
    expect(
      defineConfig({
        modules: [
          {
            resolve: require.resolve("../__fixtures__/define-config/github"),
            options: {
              apiKey: "test",
            },
          },
        ],
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "GithubModuleService": {
            "options": {
              "apiKey": "test",
            },
            "resolve": "<fixtures>/define-config/github/index.ts",
          },
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should merge custom modules when an array is provided with a key to override the module registration name", function () {
    expect(
      defineConfig({
        modules: [
          {
            key: "GithubModuleServiceOverride",
            resolve: require.resolve("../__fixtures__/define-config/github"),
            options: {
              apiKey: "test",
            },
          },
        ],
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "GithubModuleServiceOverride": {
            "options": {
              "apiKey": "test",
            },
            "resolve": "<fixtures>/define-config/github/index.ts",
          },
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should merge custom project.http config", function () {
    expect(
      defineConfig({
        projectConfig: {
          http: {
            adminCors: "http://localhost:3000",
          } as any,
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:3000",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should include disabled modules", function () {
    expect(
      defineConfig({
        projectConfig: {
          http: {
            adminCors: "http://localhost:3000",
          } as any,
        },
        modules: {
          [Modules.CART]: false,
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "disable": true,
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:3000",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should include cloud-based modules when in cloud execution context", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = "redis://localhost:6379"
    process.env.CACHE_REDIS_URL = "redis://localhost:6379"
    process.env.S3_FILE_URL = "https://s3.amazonaws.com/medusa-cloud-test"
    process.env.S3_PREFIX = "test"
    process.env.S3_REGION = "us-east-1"
    process.env.S3_BUCKET = "medusa-cloud-test"
    process.env.S3_ENDPOINT = "https://s3.amazonaws.com"
    const res = defineConfig({})

    process.env = { ...originalEnv }

    expect(res).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "options": {
              "providers": [
                {
                  "id": "caching-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/caching-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "options": {
              "redisUrl": "redis://localhost:6379",
              "workerOptions": {
                "concurrency": 1,
              },
            },
            "resolve": "@medusajs/medusa/event-bus-redis",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "s3",
                  "options": {
                    "authentication_method": "s3-iam-role",
                    "bucket": "medusa-cloud-test",
                    "endpoint": "https://s3.amazonaws.com",
                    "file_url": "https://s3.amazonaws.com/medusa-cloud-test",
                    "prefix": "test",
                    "region": "us-east-1",
                  },
                  "resolve": "@medusajs/medusa/file-s3",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "options": {
              "providers": [
                {
                  "id": "locking-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/locking-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "lakebase",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "options": {
              "redis": {
                "redisUrl": "redis://localhost:6379",
              },
            },
            "resolve": "@medusajs/medusa/workflow-engine-redis",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "redisUrl": "redis://localhost:6379",
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should use inmemory modules in cloud environment if REDIS_URL is not set", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    delete process.env.REDIS_URL
    delete process.env.CACHE_REDIS_URL
    process.env.S3_FILE_URL = "https://s3.amazonaws.com/medusa-cloud-test"
    process.env.S3_PREFIX = "test"
    process.env.S3_REGION = "us-east-1"
    process.env.S3_BUCKET = "medusa-cloud-test"
    process.env.S3_ENDPOINT = "https://s3.amazonaws.com"
    const res = defineConfig({})

    process.env = { ...originalEnv }

    expect(res).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "s3",
                  "options": {
                    "authentication_method": "s3-iam-role",
                    "bucket": "medusa-cloud-test",
                    "endpoint": "https://s3.amazonaws.com",
                    "file_url": "https://s3.amazonaws.com/medusa-cloud-test",
                    "prefix": "test",
                    "region": "us-east-1",
                  },
                  "resolve": "@medusajs/medusa/file-s3",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "lakebase",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "redisUrl": undefined,
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should include cloud-based config with dynamo db", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = "redis://localhost:6379"
    process.env.CACHE_REDIS_URL = "redis://localhost:6379"
    process.env.S3_FILE_URL = "https://s3.amazonaws.com/medusa-cloud-test"
    process.env.S3_PREFIX = "test"
    process.env.S3_REGION = "us-east-1"
    process.env.S3_BUCKET = "medusa-cloud-test"
    process.env.S3_ENDPOINT = "https://s3.amazonaws.com"
    process.env.SESSION_STORE = "dynamodb"
    const res = defineConfig({})

    process.env = { ...originalEnv }

    expect(res).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "options": {
              "providers": [
                {
                  "id": "caching-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/caching-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "options": {
              "redisUrl": "redis://localhost:6379",
              "workerOptions": {
                "concurrency": 1,
              },
            },
            "resolve": "@medusajs/medusa/event-bus-redis",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "s3",
                  "options": {
                    "authentication_method": "s3-iam-role",
                    "bucket": "medusa-cloud-test",
                    "endpoint": "https://s3.amazonaws.com",
                    "file_url": "https://s3.amazonaws.com/medusa-cloud-test",
                    "prefix": "test",
                    "region": "us-east-1",
                  },
                  "resolve": "@medusajs/medusa/file-s3",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "options": {
              "providers": [
                {
                  "id": "locking-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/locking-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "lakebase",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "options": {
              "redis": {
                "redisUrl": "redis://localhost:6379",
              },
            },
            "resolve": "@medusajs/medusa/workflow-engine-redis",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "redisUrl": "redis://localhost:6379",
          "sessionOptions": {
            "dynamodbOptions": {
              "hashKey": "id",
              "initialized": true,
              "prefix": "sess:",
              "readCapacityUnits": 5,
              "skipThrowMissingSpecialKeys": true,
              "table": "medusa-sessions",
              "writeCapacityUnits": 5,
            },
          },
        },
      }
    `)
  })

  it("should allow overriding cloud-only dynamodb config values via environment variables", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.REDIS_URL = "redis://localhost:6379"
    process.env.CACHE_REDIS_URL = "redis://localhost:6379"
    process.env.S3_FILE_URL = "https://s3.amazonaws.com/medusa-cloud-test"
    process.env.S3_PREFIX = "test"
    process.env.S3_REGION = "us-east-1"
    process.env.S3_BUCKET = "medusa-cloud-test"
    process.env.S3_ENDPOINT = "https://s3.amazonaws.com"
    process.env.SESSION_STORE = "dynamodb"
    process.env.DYNAMO_DB_SESSIONS_CREATE_TABLE = "true"
    process.env.DYNAMO_DB_SESSIONS_HASH_KEY = "user_id"
    process.env.DYNAMO_DB_SESSIONS_PREFIX = "my_session:"
    process.env.DYNAMO_DB_SESSIONS_TABLE = "test-sessions"
    process.env.DYNAMO_DB_SESSIONS_READ_UNITS = "10"
    process.env.DYNAMO_DB_SESSIONS_WRITE_UNITS = "10"
    const res = defineConfig({})

    process.env = { ...originalEnv }

    expect(res).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "options": {
              "providers": [
                {
                  "id": "caching-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/caching-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "options": {
              "redisUrl": "redis://localhost:6379",
              "workerOptions": {
                "concurrency": 1,
              },
            },
            "resolve": "@medusajs/medusa/event-bus-redis",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "s3",
                  "options": {
                    "authentication_method": "s3-iam-role",
                    "bucket": "medusa-cloud-test",
                    "endpoint": "https://s3.amazonaws.com",
                    "file_url": "https://s3.amazonaws.com/medusa-cloud-test",
                    "prefix": "test",
                    "region": "us-east-1",
                  },
                  "resolve": "@medusajs/medusa/file-s3",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "options": {
              "providers": [
                {
                  "id": "locking-redis",
                  "is_default": true,
                  "options": {
                    "redisUrl": "redis://localhost:6379",
                  },
                  "resolve": "@medusajs/medusa/locking-redis",
                },
              ],
            },
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "lakebase",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "options": {
              "redis": {
                "redisUrl": "redis://localhost:6379",
              },
            },
            "resolve": "@medusajs/medusa/workflow-engine-redis",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "redisUrl": "redis://localhost:6379",
          "sessionOptions": {
            "dynamodbOptions": {
              "hashKey": "user_id",
              "initialized": false,
              "prefix": "my_session:",
              "readCapacityUnits": 10,
              "skipThrowMissingSpecialKeys": true,
              "table": "test-sessions",
              "writeCapacityUnits": 10,
            },
          },
        },
      }
    `)
  })

  it("should include default plugins", function () {
    const config = defineConfig()
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
    ])
  })

  it("should append custom plugins to defaults", function () {
    const config = defineConfig({
      plugins: [
        { resolve: "@medusajs/custom-plugin", options: { key: "value" } },
      ],
    })
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
      { resolve: "@medusajs/custom-plugin", options: { key: "value" } },
    ])
  })

  it("should handle multiple custom plugins", function () {
    const config = defineConfig({
      plugins: [
        { resolve: "@medusajs/plugin-one", options: { setting: "a" } },
        { resolve: "@medusajs/plugin-two", options: { setting: "b" } },
        { resolve: "./local-plugin", options: {} },
      ],
    })
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
      { resolve: "@medusajs/plugin-one", options: { setting: "a" } },
      { resolve: "@medusajs/plugin-two", options: { setting: "b" } },
      { resolve: "./local-plugin", options: {} },
    ])
  })

  it("should merge plugins", function () {
    const config = defineConfig({
      plugins: [
        { resolve: "@medusajs/draft-order", options: { setting: "a" } },
      ],
    })
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: { setting: "a" } },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
    ])
  })

  it("should include the cloud plugin by default", function () {
    const config = defineConfig({
      plugins: [
        { resolve: "@medusajs/cloud-plugin", options: { cloud: true } },
      ],
    })

    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
      { resolve: "@medusajs/cloud-plugin", options: { cloud: true } },
    ])
  })

  it("should pass Medusa Cloud env variables to the cloud plugin", function () {
    const originalEnv = { ...process.env }
    process.env.MEDUSA_CLOUD_API_URL = "https://api.staging.medusajs.cloud"
    process.env.MEDUSA_CLOUD_ORGANIZATION_ID = "org_123"
    process.env.MEDUSA_CLOUD_PLAN_HANDLE = "pro"

    const config = defineConfig()

    process.env = { ...originalEnv }

    expect(config.plugins).toContainEqual({
      resolve: "@medusajs/cloud",
      options: {
        apiUrl: "https://api.staging.medusajs.cloud",
        organizationId: "org_123",
        planHandle: "pro",
      },
    })
  })

  it("should let the user override the cloud plugin options", function () {
    const config = defineConfig({
      plugins: [
        { resolve: "@medusajs/cloud", options: { organizationId: "org_1" } },
      ],
    })

    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      { resolve: "@medusajs/cloud", options: { organizationId: "org_1" } },
    ])
  })

  it("should not include the cloud plugin when it's disabled", function () {
    const config = defineConfig({
      plugins: [{ resolve: "@medusajs/cloud", options: { disabled: true } }],
    })

    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
    ])
  })

  it("should handle empty plugins array", function () {
    const config = defineConfig({
      plugins: [],
    })
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
    ])
  })

  it("should handle undefined plugins", function () {
    const config = defineConfig({
      modules: {},
    })
    expect(config.plugins).toEqual([
      { resolve: "@medusajs/draft-order", options: {} },
      {
        resolve: "@medusajs/cloud",
        options: {
          apiUrl: undefined,
          organizationId: undefined,
          planHandle: undefined,
        },
      },
    ])
  })

  it("should allow custom dynamodb config", function () {
    expect(
      defineConfig({
        projectConfig: {
          http: {
            adminCors: "http://localhost:3000",
          } as any,
          sessionOptions: {
            dynamodbOptions: {
              clientOptions: {
                endpoint: "http://localhost:8000",
              },
              table: "medusa-sessions",
              writeCapacityUnits: 25,
              readCapacityUnits: 25,
            },
          },
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:3000",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {
            "dynamodbOptions": {
              "clientOptions": {
                "endpoint": "http://localhost:8000",
              },
              "readCapacityUnits": 25,
              "table": "medusa-sessions",
              "writeCapacityUnits": 25,
            },
          },
        },
      }
    `)
  })

  it("should add cloud options to the project config and relevant modules if the environment variables are set", function () {
    const originalEnv = { ...process.env }
    process.env.MEDUSA_BACKEND_URL = "test-backend-url"
    process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
    process.env.MEDUSA_CLOUD_API_KEY = "test-api-key"
    process.env.MEDUSA_CLOUD_EMAILS_ENDPOINT = "test-emails-endpoint"
    process.env.MEDUSA_CLOUD_PAYMENTS_ENDPOINT = "test-payments-endpoint"
    process.env.MEDUSA_CLOUD_PAYMENT_ACCOUNTS = "default, eu"
    process.env.MEDUSA_CLOUD_WEBHOOK_SECRET = "test-webhook-secret"
    process.env.MEDUSA_CLOUD_OAUTH_AUTHORIZE_ENDPOINT =
      "test-oauth-authorize-endpoint"
    process.env.MEDUSA_CLOUD_OAUTH_TOKEN_ENDPOINT = "test-oauth-token-endpoint"
    process.env.MEDUSA_CLOUD_OAUTH_DISABLED = "true"
    process.env.MEDUSA_CLOUD_OAUTH_CLIENT_SECRET = "test-oauth-client-secret"
    const config = defineConfig()
    process.env = { ...originalEnv }

    expect(config).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "test-backend-url",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "cloud": {
                "api_key": "test-api-key",
                "callback_url": "test-backend-url/app/login?auth_provider=cloud",
                "disabled": true,
                "environment_handle": "test-environment",
                "oauth_audience": undefined,
                "oauth_authorize_endpoint": "test-oauth-authorize-endpoint",
                "oauth_client_secret": "test-oauth-client-secret",
                "oauth_jwks_uri": undefined,
                "oauth_token_endpoint": "test-oauth-token-endpoint",
              },
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "cloud": {
                "api_key": "test-api-key",
                "endpoint": "test-emails-endpoint",
                "environment_handle": "test-environment",
              },
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "options": {
              "cloud": {
                "api_key": "test-api-key",
                "endpoint": "test-payments-endpoint",
                "environment_handle": "test-environment",
                "payment_accounts": [
                  "default",
                  "eu",
                ],
                "webhook_secret": "test-webhook-secret",
              },
            },
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "cloud": {
                "api_key": "test-api-key",
                "endpoint": undefined,
                "environment_handle": "test-environment",
              },
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "cloud": {
            "apiKey": "test-api-key",
            "auditEndpoint": undefined,
            "emailsEndpoint": "test-emails-endpoint",
            "environmentHandle": "test-environment",
            "oauthAudience": undefined,
            "oauthAuthorizeEndpoint": "test-oauth-authorize-endpoint",
            "oauthCallbackUrl": undefined,
            "oauthClientSecret": "test-oauth-client-secret",
            "oauthDisabled": true,
            "oauthJwksUri": undefined,
            "oauthTokenEndpoint": "test-oauth-token-endpoint",
            "paymentAccounts": [
              "default",
              "eu",
            ],
            "paymentsEndpoint": "test-payments-endpoint",
            "searchEndpoint": undefined,
            "searchSeedOnStart": undefined,
            "tracesEndpoint": undefined,
            "tracesResourceAttributes": undefined,
            "tracesSampleRatio": undefined,
            "tracesServiceName": undefined,
            "webhookSecret": "test-webhook-secret",
          },
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should merge custom redisOptions.socket with the default reconnectStrategy", function () {
    const config = defineConfig({
      projectConfig: {
        http: {} as any,
        redisOptions: { name: "medusa", socket: { connectTimeout: 10000 } },
      },
    })

    expect(config.projectConfig.redisOptions).toEqual({
      name: "medusa",
      commandOptions: { timeout: 60000 },
      socket: {
        connectTimeout: 10000,
        reconnectStrategy: expect.any(Function),
      },
    })
  })

  it("should allow overriding the default redisOptions reconnectStrategy", function () {
    const reconnectStrategy = () => false as const
    const config = defineConfig({
      projectConfig: {
        http: {} as any,
        redisOptions: { socket: { reconnectStrategy } },
      },
    })

    expect(config.projectConfig.redisOptions?.socket?.reconnectStrategy).toBe(
      reconnectStrategy
    )
  })

  it("should allow overriding the default redisOptions command timeout", function () {
    const config = defineConfig({
      projectConfig: {
        http: {} as any,
        redisOptions: { commandOptions: { timeout: 5000 } },
      },
    })

    expect(config.projectConfig.redisOptions?.commandOptions).toEqual({
      timeout: 5000,
    })
  })

  it("should merge custom projectConfig.cloud", function () {
    const originalEnv = { ...process.env }
    process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
    process.env.MEDUSA_CLOUD_API_KEY = "test-api-key"
    process.env.MEDUSA_CLOUD_EMAILS_ENDPOINT = "test-emails-endpoint"
    process.env.MEDUSA_CLOUD_PAYMENTS_ENDPOINT = "test-payments-endpoint"
    process.env.MEDUSA_CLOUD_WEBHOOK_SECRET = "test-webhook-secret"
    const config = defineConfig({
      projectConfig: {
        http: {} as any,
        cloud: {
          environmentHandle: "overriden-environment",
          apiKey: "overriden-api-key",
          webhookSecret: "overriden-webhook-secret",
          emailsEndpoint: "overriden-emails-endpoint",
          paymentsEndpoint: "overriden-payments-endpoint",
          oauthAuthorizeEndpoint: "overriden-oauth-authorize-endpoint",
          oauthTokenEndpoint: "overriden-oauth-token-endpoint",
          oauthDisabled: true,
        },
      },
    })
    process.env = { ...originalEnv }

    expect(config).toMatchInlineSnapshot(`
      {
        "admin": {
          "backendUrl": "/",
          "maxUploadFileSize": 1048576,
          "path": "/app",
        },
        "featureFlags": {},
        "logger": undefined,
        "modules": {
          "api_key": {
            "resolve": "@medusajs/medusa/api-key",
          },
          "auth": {
            "options": {
              "cloud": {
                "api_key": "overriden-api-key",
                "callback_url": "//app/login?auth_provider=cloud",
                "disabled": true,
                "environment_handle": "overriden-environment",
                "oauth_audience": undefined,
                "oauth_authorize_endpoint": "overriden-oauth-authorize-endpoint",
                "oauth_client_secret": undefined,
                "oauth_jwks_uri": undefined,
                "oauth_token_endpoint": "overriden-oauth-token-endpoint",
              },
              "mfa": {
                "encryption_key": undefined,
              },
              "providers": [
                {
                  "id": "emailpass",
                  "resolve": "@medusajs/medusa/auth-emailpass",
                },
              ],
            },
            "resolve": "@medusajs/medusa/auth",
          },
          "caching": {
            "resolve": "@medusajs/medusa/caching",
          },
          "cart": {
            "resolve": "@medusajs/medusa/cart",
          },
          "currency": {
            "resolve": "@medusajs/medusa/currency",
          },
          "customer": {
            "resolve": "@medusajs/medusa/customer",
          },
          "event_bus": {
            "resolve": "@medusajs/medusa/event-bus-local",
          },
          "file": {
            "options": {
              "providers": [
                {
                  "id": "local",
                  "resolve": "@medusajs/medusa/file-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/file",
          },
          "fulfillment": {
            "options": {
              "providers": [
                {
                  "id": "manual",
                  "resolve": "@medusajs/medusa/fulfillment-manual",
                },
              ],
            },
            "resolve": "@medusajs/medusa/fulfillment",
          },
          "inventory": {
            "resolve": "@medusajs/medusa/inventory",
          },
          "locking": {
            "resolve": "@medusajs/medusa/locking",
          },
          "notification": {
            "options": {
              "cloud": {
                "api_key": "overriden-api-key",
                "endpoint": "overriden-emails-endpoint",
                "environment_handle": "overriden-environment",
              },
              "providers": [
                {
                  "id": "local",
                  "options": {
                    "channels": [
                      "feed",
                    ],
                    "name": "Local Notification Provider",
                  },
                  "resolve": "@medusajs/medusa/notification-local",
                },
              ],
            },
            "resolve": "@medusajs/medusa/notification",
          },
          "order": {
            "resolve": "@medusajs/medusa/order",
          },
          "payment": {
            "options": {
              "cloud": {
                "api_key": "overriden-api-key",
                "endpoint": "overriden-payments-endpoint",
                "environment_handle": "overriden-environment",
                "payment_accounts": undefined,
                "webhook_secret": "overriden-webhook-secret",
              },
            },
            "resolve": "@medusajs/medusa/payment",
          },
          "pricing": {
            "resolve": "@medusajs/medusa/pricing",
          },
          "product": {
            "resolve": "@medusajs/medusa/product",
          },
          "promotion": {
            "resolve": "@medusajs/medusa/promotion",
          },
          "region": {
            "resolve": "@medusajs/medusa/region",
          },
          "sales_channel": {
            "resolve": "@medusajs/medusa/sales-channel",
          },
          "search": {
            "options": {
              "cloud": {
                "api_key": "overriden-api-key",
                "endpoint": undefined,
                "environment_handle": "overriden-environment",
              },
              "providers": [
                {
                  "id": "postgres",
                  "options": {
                    "engine": "native",
                  },
                  "resolve": "@medusajs/medusa/search-postgres",
                },
              ],
            },
            "resolve": "@medusajs/medusa/search",
          },
          "settings": {
            "resolve": "@medusajs/medusa/settings",
          },
          "stock_location": {
            "resolve": "@medusajs/medusa/stock-location",
          },
          "store": {
            "resolve": "@medusajs/medusa/store",
          },
          "tax": {
            "resolve": "@medusajs/medusa/tax",
          },
          "translation": {
            "resolve": "@medusajs/medusa/translation",
          },
          "user": {
            "options": {
              "jwt_options": undefined,
              "jwt_public_key": undefined,
              "jwt_secret": "supersecret",
              "jwt_verify_options": undefined,
            },
            "resolve": "@medusajs/medusa/user",
          },
          "workflows": {
            "resolve": "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
        "plugins": [
          {
            "options": {},
            "resolve": "@medusajs/draft-order",
          },
          {
            "options": {
              "apiUrl": undefined,
              "organizationId": undefined,
              "planHandle": undefined,
            },
            "resolve": "@medusajs/cloud",
          },
        ],
        "projectConfig": {
          "cloud": {
            "apiKey": "overriden-api-key",
            "auditEndpoint": undefined,
            "emailsEndpoint": "overriden-emails-endpoint",
            "environmentHandle": "overriden-environment",
            "oauthAudience": undefined,
            "oauthAuthorizeEndpoint": "overriden-oauth-authorize-endpoint",
            "oauthCallbackUrl": undefined,
            "oauthClientSecret": undefined,
            "oauthDisabled": true,
            "oauthJwksUri": undefined,
            "oauthTokenEndpoint": "overriden-oauth-token-endpoint",
            "paymentAccounts": undefined,
            "paymentsEndpoint": "overriden-payments-endpoint",
            "searchEndpoint": undefined,
            "searchSeedOnStart": undefined,
            "tracesEndpoint": undefined,
            "tracesResourceAttributes": undefined,
            "tracesSampleRatio": undefined,
            "tracesServiceName": undefined,
            "webhookSecret": "overriden-webhook-secret",
          },
          "databaseUrl": "postgres://localhost/medusa-starter-default",
          "http": {
            "adminCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authCors": "http://localhost:7000,http://localhost:7001,http://localhost:5173",
            "authMethodsPerActor": {
              "user": [
                "emailpass",
              ],
            },
            "cookieSecret": "supersecret",
            "jwtPublicKey": undefined,
            "jwtSecret": "supersecret",
            "rbacActorTypes": [
              "user",
            ],
            "restrictedFields": {
              "store": [
                "order",
                "orders",
              ],
            },
            "storeCors": "http://localhost:8000",
          },
          "redisOptions": {
            "commandOptions": {
              "timeout": 60000,
            },
            "socket": {
              "reconnectStrategy": [Function],
            },
          },
          "sessionOptions": {},
        },
      }
    `)
  })

  it("should use Medusa Cloud search when MEDUSA_CLOUD_SEARCH_ENDPOINT is set in cloud", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
    process.env.MEDUSA_CLOUD_API_KEY = "test-api-key"
    process.env.MEDUSA_CLOUD_SEARCH_ENDPOINT = "https://search.medusa.cloud"

    const config = defineConfig()

    process.env = { ...originalEnv }

    expect(config.modules!["search"]).toEqual({
      resolve: "@medusajs/medusa/search",
      options: {
        cloud: {
          api_key: "test-api-key",
          endpoint: "https://search.medusa.cloud",
          environment_handle: "test-environment",
        },
        providers: [
          {
            id: "postgres",
            options: {
              engine: "lakebase",
            },
            resolve: "@medusajs/medusa/search-postgres",
          },
        ],
        default_provider: "search-medusa",
      },
    })
    expect(config.projectConfig.cloud?.searchEndpoint).toBe(
      "https://search.medusa.cloud"
    )
  })

  it("should only pass the endpoint's own credentials to Medusa Cloud search", function () {
    const originalEnv = { ...process.env }

    process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
    process.env.MEDUSA_CLOUD_API_KEY = "sk_local_payments"
    process.env.MEDUSA_CLOUD_SEARCH_ENDPOINT =
      "https://test-environment:sk_search_key@search.medusa.cloud"

    const config = defineConfig()

    process.env = { ...originalEnv }

    expect(config.modules!["search"]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          cloud: {
            endpoint:
              "https://test-environment:sk_search_key@search.medusa.cloud",
          },
        }),
      })
    )
  })

  it("should turn off seeding on start when MEDUSA_CLOUD_SEARCH_SEED_ON_START is false", function () {
    const originalEnv = { ...process.env }

    process.env.EXECUTION_CONTEXT = "medusa-cloud"
    process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
    process.env.MEDUSA_CLOUD_API_KEY = "test-api-key"
    process.env.MEDUSA_CLOUD_SEARCH_ENDPOINT = "https://search.medusa.cloud"
    process.env.MEDUSA_CLOUD_SEARCH_SEED_ON_START = "false"

    const config = defineConfig()

    process.env = { ...originalEnv }

    expect(config.modules!["search"]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({ seed_on_start: false }),
      })
    )
  })

  it("should add the Medusa Cloud tracing options while MEDUSA_CLOUD_TRACING is true", function () {
    process.env.MEDUSA_CLOUD_OTEL_EXPORTER_OTLP_ENDPOINT =
      "http://collector:4318"
    process.env.MEDUSA_CLOUD_OTEL_SERVICE_NAME = "cloud-env"
    process.env.MEDUSA_CLOUD_OTEL_RESOURCE_ATTRIBUTES =
      "medusajs.cloud.project_handle=project, url=https://a.b/?c=d,,invalid"
    process.env.MEDUSA_CLOUD_OTEL_TRACES_SAMPLER_ARG = "0.25"

    expect(defineConfig().projectConfig.cloud?.tracesEndpoint).toBeUndefined()

    process.env.MEDUSA_CLOUD_TRACING = "true"

    expect(defineConfig().projectConfig.cloud).toEqual(
      expect.objectContaining({
        tracesEndpoint: "http://collector:4318",
        tracesServiceName: "cloud-env",
        tracesResourceAttributes: {
          "medusajs.cloud.project_handle": "project",
          url: "https://a.b/?c=d",
        },
        tracesSampleRatio: 0.25,
      })
    )
  })

  it("should use Medusa Cloud's search and payments hostnames with a Medusa OIDC token", function () {
    process.env.MEDUSA_OIDC_TOKEN = "medusa-oidc-token"

    const config = defineConfig()

    expect(config.projectConfig.cloud).toEqual(
      expect.objectContaining({
        searchEndpoint: "https://search.medusajs.cloud",
        paymentsEndpoint: "https://pay.medusajs.cloud",
        paymentAccounts: ["default"],
      })
    )
    expect(config.modules!["search"]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          default_provider: "search-medusa",
        }),
      })
    )
    expect(config.modules!["payment"]).toEqual(
      expect.objectContaining({
        options: expect.objectContaining({
          cloud: expect.objectContaining({
            endpoint: "https://pay.medusajs.cloud",
            payment_accounts: ["default"],
          }),
        }),
      })
    )
  })

  it("should prefer the endpoint and payment account variables over the OIDC defaults", function () {
    const originalEnv = { ...process.env }

    process.env.MEDUSA_OIDC_TOKEN_FILE = "/var/run/medusa/token"
    process.env.MEDUSA_CLOUD_SEARCH_ENDPOINT = "https://search.staging.test"
    process.env.MEDUSA_CLOUD_PAYMENTS_ENDPOINT = "https://pay.staging.test"
    process.env.MEDUSA_CLOUD_PAYMENT_ACCOUNTS = "eu"

    const config = defineConfig()

    process.env = { ...originalEnv }

    expect(config.projectConfig.cloud).toEqual(
      expect.objectContaining({
        searchEndpoint: "https://search.staging.test",
        paymentsEndpoint: "https://pay.staging.test",
        paymentAccounts: ["eu"],
      })
    )
  })

  it("should not default to Medusa Cloud's hostnames without a Medusa OIDC token", function () {
    const config = defineConfig()

    expect(config.projectConfig.cloud?.searchEndpoint).toBeUndefined()
    expect(config.projectConfig.cloud?.paymentsEndpoint).toBeUndefined()
    expect(config.projectConfig.cloud?.paymentAccounts).toBeUndefined()
  })

  describe("licensed module defaults", function () {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519")
    const AUDIT_ENV_VARS = [
      "EXECUTION_CONTEXT",
      "MEDUSA_LICENSE_KEY",
      "MEDUSA_LICENSE_PUBLIC_KEY",
    ]
    const savedEnv: Record<string, string | undefined> = {}

    const toSegment = (value: object) =>
      Buffer.from(JSON.stringify(value), "utf-8").toString("base64url")

    const setLicense = (features: string[]) => {
      const header = toSegment({ alg: "EdDSA" })
      const payload = toSegment({ sub: "org_01", features })
      const signature = sign(
        null,
        Buffer.from(`${header}.${payload}`, "utf-8"),
        privateKey
      ).toString("base64url")

      process.env.MEDUSA_LICENSE_KEY = `${header}.${payload}.${signature}`
      process.env.MEDUSA_LICENSE_PUBLIC_KEY = publicKey
        .export({ type: "spki", format: "pem" })
        .toString()
    }

    const setCloud = ({ endpoint = true } = {}) => {
      process.env.EXECUTION_CONTEXT = "medusa-cloud"
      process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE = "test-environment"
      process.env.MEDUSA_CLOUD_API_KEY = "test-api-key"
      if (endpoint) {
        process.env.MEDUSA_CLOUD_AUDIT_ENDPOINT = "https://audit.medusa.cloud"
      }
    }

    const cloudOptions = {
      api_key: "test-api-key",
      endpoint: "https://audit.medusa.cloud",
      environment_handle: "test-environment",
    }

    beforeEach(() => {
      AUDIT_ENV_VARS.forEach((key) => {
        savedEnv[key] = process.env[key]
        delete process.env[key]
      })
    })

    afterEach(() => {
      AUDIT_ENV_VARS.forEach((key) => {
        if (savedEnv[key] === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = savedEnv[key]
        }
      })
    })

    it("should add the audit module with the Cloud options in cloud when the endpoint is set and the license covers audit", function () {
      setCloud()
      setLicense(["audit"])

      const config = defineConfig()

      expect(config.modules![Modules.AUDIT]).toEqual({
        resolve: "@medusajs/medusa/audit",
        options: { cloud: cloudOptions },
      })
      expect(config.projectConfig.cloud?.auditEndpoint).toBe(
        "https://audit.medusa.cloud"
      )
    })

    it("should not add the audit module in cloud without a license", function () {
      setCloud()

      const config = defineConfig()

      expect(config.modules![Modules.AUDIT]).toBeUndefined()
      expect(config.projectConfig.cloud?.auditEndpoint).toBe(
        "https://audit.medusa.cloud"
      )
    })

    it("should not add the audit module in cloud when the license does not cover audit", function () {
      setCloud()
      setLicense(["rbac"])

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should not add the audit module in cloud when the license is not authentic", function () {
      setCloud()
      setLicense(["audit"])
      process.env.MEDUSA_LICENSE_PUBLIC_KEY = generateKeyPairSync("ed25519")
        .publicKey.export({ type: "spki", format: "pem" })
        .toString()

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should not add the audit module in cloud without the audit endpoint", function () {
      setCloud({ endpoint: false })
      setLicense(["audit"])

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should add the audit module in cloud without the API key, for a Medusa OIDC token", function () {
      setCloud()
      setLicense(["audit"])
      delete process.env.MEDUSA_CLOUD_API_KEY

      expect(defineConfig().modules![Modules.AUDIT]).toEqual(
        expect.objectContaining({ resolve: "@medusajs/medusa/audit" })
      )
    })

    it("should not add the audit module in cloud with the API key but no environment handle", function () {
      setCloud()
      setLicense(["audit"])
      delete process.env.MEDUSA_CLOUD_ENVIRONMENT_HANDLE

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should not add the audit module outside cloud even with the endpoint and license", function () {
      setCloud()
      delete process.env.EXECUTION_CONTEXT
      setLicense(["audit"])

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should keep a user audit module that turns auditing off in cloud", function () {
      setCloud()
      setLicense(["audit"])

      const config = defineConfig({
        modules: [
          { resolve: "@medusajs/medusa/audit", options: { enabled: false } },
        ],
      })

      expect(config.modules![Modules.AUDIT]).toEqual({
        resolve: "@medusajs/medusa/audit",
        options: { cloud: cloudOptions, enabled: false },
      })
    })

    it("should keep a user audit module that disables it in cloud", function () {
      setCloud()
      setLicense(["audit"])

      const config = defineConfig({
        modules: [{ resolve: "@medusajs/medusa/audit", disable: true }],
      })

      expect(config.modules![Modules.AUDIT]).toEqual(
        expect.objectContaining({
          resolve: "@medusajs/medusa/audit",
          disable: true,
        })
      )
      expect(
        (config.modules![Modules.AUDIT] as any).options?.providers
      ).toBeUndefined()
    })

    it("should keep user audit providers and options over the cloud defaults", function () {
      setCloud()
      setLicense(["audit"])
      const providers = [{ resolve: "./my-audit-provider", id: "mine" }]

      const config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/audit",
            options: {
              providers,
              default_provider: "mine",
              cloud: { endpoint: "https://custom.example" },
            },
          },
        ],
      })

      expect(config.modules![Modules.AUDIT]).toEqual({
        resolve: "@medusajs/medusa/audit",
        options: {
          providers,
          default_provider: "mine",
          cloud: { endpoint: "https://custom.example" },
        },
      })
    })

    it("should not add the audit module when self-hosted", function () {
      setLicense(["audit"])

      expect(defineConfig().modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should leave a self-hosted audit module entry as written", function () {
      const config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/audit",
            options: { retention_days: 365 },
          },
        ],
      })

      expect(config.modules![Modules.AUDIT]).toEqual({
        resolve: "@medusajs/medusa/audit",
        options: { retention_days: 365 },
      })
    })

    it("should pass the cloud options when a self-hosted application sets the audit endpoint", function () {
      setCloud()
      delete process.env.EXECUTION_CONTEXT

      const config = defineConfig({
        modules: [{ resolve: "@medusajs/medusa/audit" }],
      })

      expect(config.modules![Modules.AUDIT]).toEqual({
        resolve: "@medusajs/medusa/audit",
        options: { cloud: cloudOptions },
      })
    })

    it("should add the rbac module in cloud when the license covers rbac", function () {
      setCloud({ endpoint: false })
      setLicense(["rbac"])

      const config = defineConfig()

      expect(config.modules![Modules.RBAC]).toEqual({
        resolve: "@medusajs/medusa/rbac",
      })
      expect(config.modules![Modules.AUDIT]).toBeUndefined()
    })

    it("should not add the rbac module in cloud without a license", function () {
      setCloud()

      expect(defineConfig().modules![Modules.RBAC]).toBeUndefined()
    })

    it("should not add the rbac module in cloud when the license does not cover rbac", function () {
      setCloud()
      setLicense(["audit"])

      expect(defineConfig().modules![Modules.RBAC]).toBeUndefined()
    })

    it("should not add the rbac module when self-hosted", function () {
      setLicense(["rbac"])

      expect(defineConfig().modules![Modules.RBAC]).toBeUndefined()
    })

    it("should keep a user rbac module entry over the cloud default", function () {
      setCloud()
      setLicense(["rbac"])
      const options = {
        actors: { user: { grantees: [{ entity: "team", path: "teams.id" }] } },
      }

      const config = defineConfig({
        modules: [{ resolve: "@medusajs/medusa/rbac", options }],
      })

      expect(config.modules![Modules.RBAC]).toEqual({
        resolve: "@medusajs/medusa/rbac",
        options,
      })
    })

    it("should keep a user rbac module that disables it in cloud", function () {
      setCloud()
      setLicense(["rbac"])

      const config = defineConfig({
        modules: [{ resolve: "@medusajs/medusa/rbac", disable: true }],
      })

      expect(config.modules![Modules.RBAC]).toEqual(
        expect.objectContaining({
          resolve: "@medusajs/medusa/rbac",
          disable: true,
        })
      )
    })
  })

  describe("cloud caching defaults", function () {
    const originalEnv = { ...process.env }

    afterEach(() => {
      process.env = { ...originalEnv }
    })

    it("should fall back to REDIS_URL for caching-redis when CACHE_REDIS_URL is not set in cloud", function () {
      process.env.EXECUTION_CONTEXT = "medusa-cloud"
      process.env.REDIS_URL = "redis://localhost:6379"
      delete process.env.CACHE_REDIS_URL

      const config = defineConfig()

      expect(config.modules![Modules.CACHE]).toBeUndefined()
      expect(config.modules![Modules.CACHING]).toEqual({
        resolve: "@medusajs/medusa/caching",
        options: {
          providers: [
            {
              id: "caching-redis",
              resolve: "@medusajs/medusa/caching-redis",
              is_default: true,
              options: {
                redisUrl: "redis://localhost:6379",
              },
            },
          ],
        },
      })
    })
  })

  describe("secret defaults", function () {
    const originalNodeEnv = process.env.NODE_ENV
    const originalJwtSecret = process.env.JWT_SECRET
    const originalCookieSecret = process.env.COOKIE_SECRET

    afterEach(() => {
      process.env.NODE_ENV = originalNodeEnv
      if (originalJwtSecret === undefined) {
        delete process.env.JWT_SECRET
      } else {
        process.env.JWT_SECRET = originalJwtSecret
      }
      if (originalCookieSecret === undefined) {
        delete process.env.COOKIE_SECRET
      } else {
        process.env.COOKIE_SECRET = originalCookieSecret
      }
    })

    it("should apply the default secret in non-production environments when no env vars are set", function () {
      process.env.NODE_ENV = "development"
      delete process.env.JWT_SECRET
      delete process.env.COOKIE_SECRET

      const config = defineConfig()

      expect(config.projectConfig.http.jwtSecret).toBe("supersecret")
      expect(config.projectConfig.http.cookieSecret).toBe("supersecret")
      expect((config.modules!["user"] as any).options.jwt_secret).toBe(
        "supersecret"
      )
    })

    it("should not apply the default secret when NODE_ENV is production", function () {
      process.env.NODE_ENV = "production"
      delete process.env.JWT_SECRET
      delete process.env.COOKIE_SECRET

      const config = defineConfig()

      expect(config.projectConfig.http.jwtSecret).toBeUndefined()
      expect(config.projectConfig.http.cookieSecret).toBeUndefined()
      expect(
        (config.modules!["user"] as any).options.jwt_secret
      ).toBeUndefined()
    })

    it("should not apply the default secret when NODE_ENV is prod", function () {
      process.env.NODE_ENV = "prod"
      delete process.env.JWT_SECRET
      delete process.env.COOKIE_SECRET

      const config = defineConfig()

      expect(config.projectConfig.http.jwtSecret).toBeUndefined()
      expect(config.projectConfig.http.cookieSecret).toBeUndefined()
      expect(
        (config.modules!["user"] as any).options.jwt_secret
      ).toBeUndefined()
    })

    it("should use the configured env var secrets in production", function () {
      process.env.NODE_ENV = "production"
      process.env.JWT_SECRET = "prod-jwt-secret"
      process.env.COOKIE_SECRET = "prod-cookie-secret"

      const config = defineConfig()

      expect(config.projectConfig.http.jwtSecret).toBe("prod-jwt-secret")
      expect(config.projectConfig.http.cookieSecret).toBe("prod-cookie-secret")
      expect((config.modules!["user"] as any).options.jwt_secret).toBe(
        "prod-jwt-secret"
      )
    })

    it("should prefer user-provided jwtSecret in production over the missing env var", function () {
      process.env.NODE_ENV = "production"
      delete process.env.JWT_SECRET
      delete process.env.COOKIE_SECRET

      const config = defineConfig({
        projectConfig: {
          http: {
            jwtSecret: "configured-jwt-secret",
            cookieSecret: "configured-cookie-secret",
          },
        } as any,
      })

      expect(config.projectConfig.http.jwtSecret).toBe("configured-jwt-secret")
      expect(config.projectConfig.http.cookieSecret).toBe(
        "configured-cookie-secret"
      )
      expect((config.modules!["user"] as any).options.jwt_secret).toBe(
        "configured-jwt-secret"
      )
    })
  })

  describe("legacy workflow engine modules with the workflow_engine_v2 flag", () => {
    let warn: jest.SpyInstance

    beforeEach(() => {
      warn = jest.spyOn(console, "warn").mockImplementation(() => {})
      process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2 = "true"
    })

    afterEach(() => {
      warn.mockRestore()
      delete process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2
    })

    it.each([
      "@medusajs/medusa/workflow-engine-inmemory",
      "@medusajs/medusa/workflow-engine-redis",
      "@medusajs/workflow-engine-inmemory",
      "@medusajs/workflow-engine-redis",
    ])("replaces %s with the workflows module", (resolve) => {
      const config = defineConfig({ modules: [{ resolve }] })

      expect(config.modules![Modules.WORKFLOW_ENGINE]).toEqual({
        resolve: "@medusajs/medusa/workflows",
        options: {},
      })
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn.mock.calls[0][0]).toContain(resolve)
      expect(warn.mock.calls[0][0]).toContain("@medusajs/medusa/workflows")
    })

    it("keeps the Redis URL of the old engine as the notifier", () => {
      const config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/workflow-engine-redis",
            options: {
              redis: { url: "redis://old:6379" },
              queueName: "medusa-workflows",
            },
          },
        ],
      })

      expect(config.modules![Modules.WORKFLOW_ENGINE]).toEqual({
        resolve: "@medusajs/medusa/workflows",
        options: {
          notifier: { type: "redis", url: "redis://old:6379" },
        },
      })
      expect(warn.mock.calls[0][0]).toContain("queue and worker options")
    })

    it.each([
      [{ redis: { url: "redis://a", options: { tls: {}, username: "u" } } }],
      [{ redis: { redisUrl: "redis://a", redisOptions: { tls: {} } } }],
    ])("warns that the Redis client options in %j are not kept", (options) => {
      defineConfig({
        modules: [{ resolve: "@medusajs/workflow-engine-redis", options }],
      })

      const lost = warn.mock.calls
        .map((call) => String(call[0]))
        .find((message) => message.includes("client options"))
      expect(lost).toContain("tls")
      expect(lost).not.toContain("redis://a")
    })

    it.each([
      [{ redis: { redisUrl: "redis://a" } }, "redis://a"],
      [{ url: "redis://b" }, "redis://b"],
    ])("reads the Redis URL from %j", (options, redisUrl) => {
      const config = defineConfig({
        modules: [{ resolve: "@medusajs/workflow-engine-redis", options }],
      })

      expect((config.modules![Modules.WORKFLOW_ENGINE] as any).options).toEqual(
        { notifier: { type: "redis", url: redisUrl } }
      )
    })

    it("replaces an old engine in the object form", () => {
      const config = defineConfig({
        modules: {
          [Modules.WORKFLOW_ENGINE]: {
            resolve: "@medusajs/medusa/workflow-engine-inmemory",
          },
        },
      })

      expect(config.modules![Modules.WORKFLOW_ENGINE]).toEqual({
        resolve: "@medusajs/medusa/workflows",
        options: {},
      })
    })

    it("leaves the workflows module alone", () => {
      const config = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/workflows",
            options: { notifier: { type: "redis", url: "redis://new" } },
          },
        ],
      })

      expect(config.modules![Modules.WORKFLOW_ENGINE]).toEqual({
        resolve: "@medusajs/medusa/workflows",
        options: { notifier: { type: "redis", url: "redis://new" } },
      })
      expect(warn).not.toHaveBeenCalled()
    })
  })

  describe("the workflow_engine_v2 flag", () => {
    afterEach(() => {
      delete process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2
      delete process.env.REDIS_URL
      delete process.env.EXECUTION_CONTEXT
    })

    const workflowEngineOf = (config: ReturnType<typeof defineConfig>) =>
      (config.modules as Record<string, any>)[Modules.WORKFLOW_ENGINE]

    it("keeps a legacy workflow engine module when the flag is off", () => {
      const config = defineConfig({
        modules: [{ resolve: "@medusajs/medusa/workflow-engine-redis" }],
      })

      expect(workflowEngineOf(config).resolve).toEqual(
        "@medusajs/medusa/workflow-engine-redis"
      )
    })

    it("uses the workflows module when the flag is on in the config", () => {
      const config = defineConfig({
        featureFlags: { workflow_engine_v2: true },
      })

      expect(workflowEngineOf(config).resolve).toEqual(
        "@medusajs/medusa/workflows"
      )
    })

    it("takes the environment variable over the config", () => {
      process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2 = "false"
      const config = defineConfig({
        featureFlags: { workflow_engine_v2: true },
      })

      expect(workflowEngineOf(config).resolve).toEqual(
        "@medusajs/medusa/workflow-engine-inmemory"
      )
    })

    it("uses the workflows module with a Redis notifier on cloud", () => {
      process.env.MEDUSA_FF_WORKFLOW_ENGINE_V2 = "true"
      process.env.REDIS_URL = "redis://localhost:6379"
      process.env.EXECUTION_CONTEXT = "medusa-cloud"
      const config = defineConfig({})

      expect(workflowEngineOf(config)).toEqual(
        expect.objectContaining({
          resolve: "@medusajs/medusa/workflows",
          options: {
            notifier: { type: "redis", url: "redis://localhost:6379" },
            preparedStatements: true,
          },
        })
      )
    })
  })

  describe("Cloud event bus", function () {
    const ENV_VARS = [
      "EXECUTION_CONTEXT",
      "REDIS_URL",
      "MEDUSA_CLOUD_EVENT_BUS",
      "MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE",
    ]
    const savedEnv: Record<string, string | undefined> = {}
    const postgres = { resolve: "@medusajs/medusa/event-bus-postgres" }
    const drain = {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: {
        redisUrl: "redis://localhost:6379",
        workerOptions: { concurrency: 1 },
        drainOnly: true,
      },
    }

    beforeEach(() => {
      ENV_VARS.forEach((key) => {
        savedEnv[key] = process.env[key]
      })
      process.env.EXECUTION_CONTEXT = "medusa-cloud"
      process.env.REDIS_URL = "redis://localhost:6379"
      delete process.env.MEDUSA_CLOUD_EVENT_BUS
      process.env.MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE = "redis"
    })

    afterEach(() => {
      ENV_VARS.forEach((key) => {
        if (savedEnv[key] === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = savedEnv[key]
        }
      })
    })

    it("should register the Postgres event bus without a key", function () {
      delete process.env.EXECUTION_CONTEXT

      const config = defineConfig({ modules: [postgres] })

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should drain the Redis event bus in cloud when the event bus is the Postgres one", function () {
      const config = defineConfig({ modules: [postgres] })

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toEqual(drain)
    })

    it("should drain the Redis event bus for the Postgres event bus registered with a key", function () {
      const config = defineConfig({
        modules: {
          [Modules.EVENT_BUS]: { resolve: "@medusajs/event-bus-postgres" },
        },
      })

      expect(config.modules!.event_bus_redis_drain).toEqual(drain)
    })

    it("should not drain the Redis event bus in cloud when the event bus is the Redis one", function () {
      const config = defineConfig({})

      expect(config.modules![Modules.EVENT_BUS]).toEqual(
        expect.objectContaining({
          resolve: "@medusajs/medusa/event-bus-redis",
        })
      )
      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should not drain the Redis event bus in cloud without REDIS_URL", function () {
      delete process.env.REDIS_URL

      const config = defineConfig({ modules: [postgres] })

      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should not drain the Redis event bus outside cloud", function () {
      delete process.env.EXECUTION_CONTEXT

      const config = defineConfig({ modules: [postgres] })

      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should use the Postgres event bus in cloud when MEDUSA_CLOUD_EVENT_BUS is postgres, and drain the Redis event bus", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "postgres"

      const config = defineConfig({})

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toEqual(drain)
    })

    it("should use the Postgres event bus in cloud when MEDUSA_CLOUD_EVENT_BUS is postgres, without REDIS_URL", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "postgres"
      delete process.env.REDIS_URL

      const config = defineConfig({})

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should use the Redis event bus in cloud when MEDUSA_CLOUD_EVENT_BUS is redis", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "redis"

      const config = defineConfig({})

      expect(config.modules![Modules.EVENT_BUS]).toEqual({
        resolve: "@medusajs/medusa/event-bus-redis",
        options: {
          redisUrl: "redis://localhost:6379",
          workerOptions: { concurrency: 1 },
        },
      })
      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it.each([
      ["redis without REDIS_URL", "redis", false],
      ["an unknown event bus", "kafka", false],
      ["an unknown event bus with REDIS_URL", "kafka", true],
    ])(
      "should warn and use the default event bus in cloud when MEDUSA_CLOUD_EVENT_BUS is %s",
      function (_, choice, withRedis) {
        const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
        process.env.MEDUSA_CLOUD_EVENT_BUS = choice
        if (!withRedis) {
          delete process.env.REDIS_URL
        }

        const config = defineConfig({})

        expect(config.modules![Modules.EVENT_BUS]).toEqual(
          expect.objectContaining({
            resolve: withRedis
              ? "@medusajs/medusa/event-bus-redis"
              : "@medusajs/medusa/event-bus-local",
          })
        )
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining("MEDUSA_CLOUD_EVENT_BUS")
        )
        warn.mockRestore()
      }
    )

    it("should let the user's event bus override MEDUSA_CLOUD_EVENT_BUS", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "redis"

      const config = defineConfig({ modules: [postgres] })

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toEqual(drain)
    })

    it("should not drain the Redis event bus when MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE is unset", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "postgres"
      delete process.env.MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE

      const config = defineConfig({})

      expect(config.modules![Modules.EVENT_BUS]).toEqual(postgres)
      expect(config.modules!.event_bus_redis_drain).toBeUndefined()
    })

    it("should warn and drain nothing when MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE is unknown", function () {
      process.env.MEDUSA_CLOUD_EVENT_BUS = "postgres"
      process.env.MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE = "true"
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {})

      try {
        const config = defineConfig({})

        expect(config.modules!.event_bus_redis_drain).toBeUndefined()
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining(
            'Unknown MEDUSA_CLOUD_EVENT_BUS_DRAIN_MODE "true"'
          )
        )
      } finally {
        warn.mockRestore()
      }
    })

    it("should let the user configure the Redis event bus drain", function () {
      const config = defineConfig({
        modules: [postgres, { key: "event_bus_redis_drain", disable: true }],
      })

      expect(config.modules!.event_bus_redis_drain).toEqual({
        disable: true,
      })
    })
  })
})
