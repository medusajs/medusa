import PostgresEventBusModule from "@medusajs/event-bus-postgres"

export * from "@medusajs/event-bus-postgres"
export {
  moveRedisEventBusQueue,
  type MoveRedisEventBusQueueResult,
} from "../utils/move-redis-event-bus-queue"

export default PostgresEventBusModule
export const discoveryPath = require.resolve("@medusajs/event-bus-postgres")
