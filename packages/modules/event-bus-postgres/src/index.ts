import { ModuleExports } from "@medusajs/framework/types"
import Loader from "./loaders"
import PostgresEventBusService from "./services/event-bus-postgres"

const service = PostgresEventBusService
const loaders = [Loader]

const moduleDefinition: ModuleExports = {
  service,
  loaders,
}

export default moduleDefinition
export * from "./types"
