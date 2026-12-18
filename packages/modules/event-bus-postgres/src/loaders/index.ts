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
    // The modules SDK's connection loader has already connected to it, as
    // for any module with models and its own database.
    const manager = container.resolve<{ getKnex?: () => unknown } | undefined>(
      "manager",
      { allowUnregistered: true }
    )
    const existing = options!.database!.connection ?? manager?.getKnex?.()
    const connection = existing ?? ModulesSdkUtils.createPgConnection(database)
    container.register({
      eventBusPostgresConnection: asValue(connection),
      // The dispatcher's pool and the notifier channel are opened from this
      // database, not the project's.
      eventBusPostgresConfig: asValue({
        projectConfig: {
          databaseUrl: database.clientUrl,
          databaseSchema: database.schema,
          databaseDriverOptions: database.driverOptions,
        },
      }),
      eventBusPostgresAppConfig: asValue(config),
      // A connection passed in, or the module's, is closed by its owner.
      eventBusPostgresOwnsConnection: asValue(!existing),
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
    eventBusPostgresAppConfig: asValue(config),
    eventBusPostgresOwnsConnection: asValue(false),
  })
}
