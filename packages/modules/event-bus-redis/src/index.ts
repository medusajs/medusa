import { ModuleExports } from "@medusajs/framework/types"
import Loader from "./loaders"
import RedisEventBusService from "./services/event-bus-redis"

const service = RedisEventBusService
const loaders = [Loader]

const moduleDefinition: ModuleExports = {
  service,
  loaders,
}

export default moduleDefinition
export * from "./initialize"
export * from "./types"
export * from "./utils/drain-queued-events"
export * from "./utils/sweep-queued-events"
