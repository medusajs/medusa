import { LoaderFunctionArgs } from "react-router-dom"

import { eventsQueryKeys } from "../../../hooks/api/events"
import { sdk } from "../../../lib/client"
import { queryClient } from "../../../lib/query-client"

export const deliveredEventLoader = async ({ params }: LoaderFunctionArgs) => {
  const id = params.id!

  return await queryClient.fetchQuery({
    queryKey: eventsQueryKeys.deliveredDetail(id),
    queryFn: () => sdk.admin.event.retrieveDelivered(id),
  })
}
