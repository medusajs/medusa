import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { ExecArgs } from "@medusajs/framework/types"
import { defineFileConfig, Modules } from "@medusajs/framework/utils"
import { moveRedisEventBusQueue } from "../utils/move-redis-event-bus-queue"

/**
 * Moves the events still queued in the Redis event bus to the Postgres event
 * bus, so switching providers loses none.
 */
export default async function moveRedisEventBusJobs({ container }: ExecArgs) {
  await moveRedisEventBusQueue(container)
}

/**
 * Disabled until the project runs the Postgres event bus, so the script runs
 * on the first `db:migrate` after a switch from the Redis event bus, not on the
 * first after an upgrade. A disabled script isn't recorded as executed.
 */
defineFileConfig({
  isDisabled: () => {
    const eventBus = MedusaModule.getModuleInstance(Modules.EVENT_BUS)?.[
      Modules.EVENT_BUS
    ]
    // `in`, not `typeof`: a lazily loaded module's stand-in returns a function
    // for any property.
    return !(eventBus && "importMessages" in eventBus)
  },
})
