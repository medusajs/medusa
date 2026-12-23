import { asValue } from "@medusajs/framework/awilix"
import { LoaderOptions, ModulesSdkTypes } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  isSharedConnectionSymbol,
  MedusaError,
  ModulesSdkUtils,
} from "@medusajs/framework/utils"
import { EventBusPostgresModuleOptions } from "../types"

/**
 * The module key, which `loadDatabaseConfig` reads `EVENT_BUS_DATABASE_*`
 * variables for.
 */
const MODULE_NAME = "event_bus"

export default async ({
  container,
  options,
}: LoaderOptions<EventBusPostgresModuleOptions>): Promise<void> => {
  const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE, {
    allowUnregistered: true,
  })

  // As for every module, `database` set by the user gives the module its own
  // database. The app sets it with the shared-connection mark otherwise.
  const own =
    options?.database &&
    !(options as Record<symbol, unknown>)[isSharedConnectionSymbol]
  if (own) {
    const database = ModulesSdkUtils.loadDatabaseConfig(
      MODULE_NAME,
      options as ModulesSdkTypes.ModuleServiceInitializeOptions
    )
    // The modules SDK's connection loader runs before this one, and opens the
    // module's own connection for a module with models.
    const manager = container.resolve<{ getKnex(): unknown } | undefined>(
      "manager",
      { allowUnregistered: true }
    )
    if (!manager) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The Postgres event bus has no connection to its own database."
      )
    }
    // A given `connection` is what the module stores events with, whatever
    // `loadDatabaseConfig` reads from the `DATABASE_URL` variables, so the
    // dispatcher claims through it too.
    container.register({
      eventBusPostgresConnection: asValue(manager.getKnex()),
      eventBusPostgresConfig: asValue(config),
      eventBusPostgresDatabase: asValue(
        options.database!.connection
          ? undefined
          : {
              clientUrl: database.clientUrl,
              schema: database.schema,
              driverOptions: database.driverOptions,
            }
      ),
      eventBusPostgresOwnDatabase: asValue(true),
    })
    return
  }

  const connection = container.resolve(
    ContainerRegistrationKeys.PG_CONNECTION,
    {
      allowUnregistered: true,
    }
  )
  if (!connection) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The Postgres event bus needs a database connection. Set the database URL in the project config, or the module's database option."
    )
  }

  container.register({
    eventBusPostgresConnection: asValue(connection),
    eventBusPostgresConfig: asValue(config),
    eventBusPostgresDatabase: asValue(undefined),
    eventBusPostgresOwnDatabase: asValue(false),
  })
}
