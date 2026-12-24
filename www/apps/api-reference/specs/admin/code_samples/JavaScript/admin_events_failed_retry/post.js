import Medusa from "@medusajs/js-sdk"

export const sdk = new Medusa({
  baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
  debug: import.meta.env.DEV,
  auth: {
    type: "session",
  },
})

sdk.admin.event.retry({ filters: { id: ["evbus_123"] } })
.then(({ retried_count, skipped_count }) => {
  console.log(retried_count, skipped_count)
})