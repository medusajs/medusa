export const Modules = {
  ANALYTICS: "analytics",
  AUTH: "auth",
  CACHE: "cache",
  CART: "cart",
  CUSTOMER: "customer",
  EVENT_BUS: "event_bus",
  INVENTORY: "inventory",
  LINK: "link_modules",
  PAYMENT: "payment",
  PRICING: "pricing",
  PRODUCT: "product",
  PROMOTION: "promotion",
  SALES_CHANNEL: "sales_channel",
  TAX: "tax",
  FULFILLMENT: "fulfillment",
  STOCK_LOCATION: "stock_location",
  USER: "user",
  WORKFLOW_ENGINE: "workflows",
  REGION: "region",
  ORDER: "order",
  API_KEY: "api_key",
  STORE: "store",
  CURRENCY: "currency",
  FILE: "file",
  NOTIFICATION: "notification",
  /**
   * @deprecated The Index Module is deprecated and will be removed in a future release. Use `query.graph()` instead, which filters across linked modules: https://docs.medusajs.com/learn/fundamentals/query#filter-by-linked-data-models-property
   */
  INDEX: "index",
  SEARCH: "search",
  LOCKING: "locking",
  SETTINGS: "settings",
  CACHING: "caching",
  TRANSLATION: "translation",
  RBAC: "rbac",
  AUDIT: "audit",
} as const

export const MODULE_PACKAGE_NAMES = {
  [Modules.ANALYTICS]: "@medusajs/medusa/analytics",
  [Modules.AUTH]: "@medusajs/medusa/auth",
  [Modules.CACHE]: "@medusajs/medusa/cache-inmemory",
  [Modules.CART]: "@medusajs/medusa/cart",
  [Modules.CUSTOMER]: "@medusajs/medusa/customer",
  [Modules.EVENT_BUS]: "@medusajs/medusa/event-bus-local",
  [Modules.INVENTORY]: "@medusajs/medusa/inventory",
  [Modules.LINK]: "@medusajs/medusa/link-modules",
  [Modules.PAYMENT]: "@medusajs/medusa/payment",
  [Modules.PRICING]: "@medusajs/medusa/pricing",
  [Modules.PRODUCT]: "@medusajs/medusa/product",
  [Modules.PROMOTION]: "@medusajs/medusa/promotion",
  [Modules.SALES_CHANNEL]: "@medusajs/medusa/sales-channel",
  [Modules.FULFILLMENT]: "@medusajs/medusa/fulfillment",
  [Modules.STOCK_LOCATION]: "@medusajs/medusa/stock-location",
  [Modules.TAX]: "@medusajs/medusa/tax",
  [Modules.USER]: "@medusajs/medusa/user",
  [Modules.WORKFLOW_ENGINE]: "@medusajs/medusa/workflow-engine-inmemory",
  [Modules.REGION]: "@medusajs/medusa/region",
  [Modules.ORDER]: "@medusajs/medusa/order",
  [Modules.API_KEY]: "@medusajs/medusa/api-key",
  [Modules.STORE]: "@medusajs/medusa/store",
  [Modules.CURRENCY]: "@medusajs/medusa/currency",
  [Modules.FILE]: "@medusajs/medusa/file",
  [Modules.NOTIFICATION]: "@medusajs/medusa/notification",
  [Modules.INDEX]: "@medusajs/medusa/index-module",
  [Modules.SEARCH]: "@medusajs/medusa/search",
  [Modules.LOCKING]: "@medusajs/medusa/locking",
  [Modules.SETTINGS]: "@medusajs/medusa/settings",
  [Modules.CACHING]: "@medusajs/medusa/caching",
  [Modules.TRANSLATION]: "@medusajs/medusa/translation",
  [Modules.RBAC]: "@medusajs/medusa/rbac",
  [Modules.AUDIT]: "@medusajs/medusa/audit",
}

export const REVERSED_MODULE_PACKAGE_NAMES = Object.entries(
  MODULE_PACKAGE_NAMES
).reduce((acc, [key, value]) => {
  acc[value] = key
  return acc
}, {})

/**
 * The workflow engine module `defineConfig` uses when the "workflow_engine_v2"
 * feature flag is on.
 */
export const WORKFLOWS_MODULE_PACKAGE_NAME = "@medusajs/medusa/workflows"

/**
 * The "workflow_engine_v2" feature flag. When it is on, `defineConfig` uses
 * `@medusajs/medusa/workflows` instead of the legacy workflow engine modules.
 */
export const WORKFLOW_ENGINE_V2_FLAG = {
  key: "workflow_engine_v2",
  env_key: "MEDUSA_FF_WORKFLOW_ENGINE_V2",
}

REVERSED_MODULE_PACKAGE_NAMES[WORKFLOWS_MODULE_PACKAGE_NAME] =
  Modules.WORKFLOW_ENGINE

// TODO: temporary fix until the event bus, cache and workflow engine are migrated to use providers and therefore only a single resolution will be good
/**
 * The legacy workflow engine modules. With the "workflow_engine_v2" feature
 * flag on, `defineConfig` replaces them with `@medusajs/medusa/workflows`.
 */
export const LEGACY_WORKFLOW_ENGINE_PACKAGE_NAMES = [
  "@medusajs/medusa/workflow-engine-inmemory",
  "@medusajs/medusa/workflow-engine-redis",
  "@medusajs/workflow-engine-inmemory",
  "@medusajs/workflow-engine-redis",
]

export const TEMPORARY_REDIS_MODULE_PACKAGE_NAMES = {
  [Modules.EVENT_BUS]: "@medusajs/medusa/event-bus-redis",
  [Modules.CACHE]: "@medusajs/medusa/cache-redis",
  [Modules.WORKFLOW_ENGINE]: "@medusajs/medusa/workflow-engine-redis",
  [Modules.LOCKING]: "@medusajs/medusa/locking-redis",
}

export const POSTGRES_EVENT_BUS_MODULE_PACKAGE_NAME =
  "@medusajs/medusa/event-bus-postgres"

REVERSED_MODULE_PACKAGE_NAMES[
  TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.EVENT_BUS]
] = Modules.EVENT_BUS
REVERSED_MODULE_PACKAGE_NAMES[POSTGRES_EVENT_BUS_MODULE_PACKAGE_NAME] =
  Modules.EVENT_BUS
REVERSED_MODULE_PACKAGE_NAMES[
  TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.CACHE]
] = Modules.CACHE
REVERSED_MODULE_PACKAGE_NAMES[
  TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.WORKFLOW_ENGINE]
] = Modules.WORKFLOW_ENGINE
REVERSED_MODULE_PACKAGE_NAMES[
  TEMPORARY_REDIS_MODULE_PACKAGE_NAMES[Modules.LOCKING]
] = Modules.LOCKING

/**
 * Making modules be referenced as a type as well.
 */
export type Modules = (typeof Modules)[keyof typeof Modules]
export const ModuleRegistrationName = Modules
