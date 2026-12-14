import { FeatureFlag, Modules } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { ICachingModuleService } from "@medusajs/framework/types"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { EventBusServiceMock } from "../__fixtures__/event-bus-mock"

jest.setTimeout(30000)

jest.spyOn(MedusaModule, "getAllJoinerConfigs").mockReturnValue([
  {
    schema: `
  type Product {
    id: ID
    title: String
  }
`,
  },
])

FeatureFlag.setFlag("caching", false)

const mockEventBus = new EventBusServiceMock()
const subscribeSpy = jest.spyOn(mockEventBus, "subscribe")

moduleIntegrationTestRunner<ICachingModuleService>({
  moduleName: Modules.CACHING,
  injectedDependencies: {
    [Modules.EVENT_BUS]: mockEventBus,
  },
  moduleOptions: {
    in_memory: {
      enable: true,
    },
  },
  testSuite: ({ service }) => {
    describe("Caching Module with the caching feature flag disabled", () => {
      it("should not subscribe to all events on the event bus", async () => {
        expect(service).toBeDefined()
        expect(subscribeSpy).not.toHaveBeenCalledWith(
          "*",
          expect.any(Function)
        )
      })
    })
  },
})
