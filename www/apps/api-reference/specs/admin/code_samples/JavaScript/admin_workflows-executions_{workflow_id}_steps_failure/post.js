import Medusa from "@medusajs/js-sdk"

export const sdk = new Medusa({
  baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
  debug: import.meta.env.DEV,
  auth: {
    type: "session",
  },
})

sdk.admin.workflowExecution.setStepFailure("create-order", { transaction_id: "123", step_id: "step-1" })
.then((data) => {
  console.log(data)
})