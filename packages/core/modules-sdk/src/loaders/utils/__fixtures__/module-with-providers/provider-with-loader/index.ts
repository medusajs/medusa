import { ModuleProvider } from "@medusajs/utils"
import { ModuleProviderWithLoaderService } from "./services/provider-service"

export * from "./services/provider-service"

export const loaderCalls = { count: 0 }

export default ModuleProvider("provider-with-loader", {
  services: [ModuleProviderWithLoaderService],
  loaders: [
    async () => {
      loaderCalls.count++
    },
  ],
})
