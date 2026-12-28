import { LoaderFunctionArgs } from "react-router-dom"

import { eventsQueryKeys } from "../../../hooks/api/events"
import { sdk } from "../../../lib/client"
import { queryClient } from "../../../lib/query-client"

export const failedEventLoader = async ({ params }: LoaderFunctionArgs) => {
  const id = params.id!

  // Always read again, as the event may have been retried since.
  return await queryClient.fetchQuery({
    queryKey: eventsQueryKeys.detail(id),
    queryFn: () => sdk.admin.event.retrieveFailed(id),
    staleTime: 0,
  })
}
