import { HttpTypes } from "@medusajs/types"
import { UIMatch } from "react-router-dom"

export const FailedEventDetailBreadcrumb = ({
  loaderData,
}: UIMatch<HttpTypes.AdminFailedEventResponse>) => {
  if (!loaderData?.event) {
    return null
  }

  return <span>{loaderData.event.name}</span>
}
