import Medusa from "@medusajs/js-sdk"

export const sdk = new Medusa({
  baseUrl: import.meta.env.VITE_BACKEND_URL || "/",
  debug: import.meta.env.DEV,
  auth: {
    type: "session",
  },
})

sdk.admin.event.listDelivered({
  name: "order.placed",
  limit: 10,
  offset: 0,
})
.then(({ events, count, limit, offset }) => {
  console.log(events)
})