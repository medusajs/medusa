import PostgresEventBusModule from "@medusajs/event-bus-postgres"

export * from "@medusajs/event-bus-postgres"

export default PostgresEventBusModule
export const discoveryPath = require.resolve("@medusajs/event-bus-postgres")
