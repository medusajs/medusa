import { defineJoinerConfig, Modules } from "@medusajs/framework/utils"
import { Asset, AssetReference } from "@models"

export const joinerConfig = defineJoinerConfig(Modules.FILE, {
  // `File` is virtual: it has no data model, and is read from the provider.
  models: [{ name: "File" }, Asset, AssetReference],
})
