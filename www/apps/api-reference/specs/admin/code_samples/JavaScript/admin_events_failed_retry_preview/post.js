import Medusa from "@medusajs/js-sdk"

export const sdk = new Medusa({
  baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
  debug: import.meta.env.DEV,
  auth: {
    type: "session",
  },
})

sdk.admin.event.previewRetry({ all: true })
.then(({ count, retryable_count, missing_subscriber_ids }) => {
  console.log(count, retryable_count, missing_subscriber_ids)
})