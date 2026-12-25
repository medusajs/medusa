import { HttpTypes } from "@medusajs/types"
import { UIMatch } from "react-router-dom"

export const DeliveredEventDetailBreadcrumb = ({
  loaderData,
}: UIMatch<HttpTypes.AdminDeliveredEventResponse>) => {
  if (!loaderData?.event) {
    return null
  }

  return <span>{loaderData.event.name}</span>
}
