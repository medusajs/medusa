import { asValue } from "@medusajs/framework/awilix"
import { LoaderOptions } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

export default async ({ container }: LoaderOptions): Promise<void> => {
  const connection = container.resolve(
    ContainerRegistrationKeys.PG_CONNECTION,
    {
      allowUnregistered: true,
    }
  )
  if (!connection) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The Postgres event bus needs a database connection. Set the database URL in the project config."
    )
  }

  container.register({
    eventBusPostgresConnection: asValue(connection),
    eventBusPostgresConfig: asValue(
      container.resolve(ContainerRegistrationKeys.CONFIG_MODULE, {
        allowUnregistered: true,
      })
    ),
  })
}
