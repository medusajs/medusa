const { completeCartWorkflow } = require("@medusajs/medusa/core-flows")
const { MedusaError } = require("@medusajs/framework/utils")

completeCartWorkflow.hooks.validate(async ({ cart }) => {
  if (!cart.customer_id && cart.metadata?.required_tier === "gold") {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Gold membership required"
    )
  }
})
