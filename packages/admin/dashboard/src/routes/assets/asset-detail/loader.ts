import { LoaderFunctionArgs } from "react-router-dom"

import { assetsQueryKeys } from "../../../hooks/api/assets"
import { sdk } from "../../../lib/client"
import { queryClient } from "../../../lib/query-client"

const assetDetailQuery = (id: string) => ({
  queryKey: assetsQueryKeys.detail(id),
  queryFn: async () => sdk.admin.asset.retrieve(id),
})

export const assetLoader = async ({ params }: LoaderFunctionArgs) => {
  return queryClient.ensureQueryData(assetDetailQuery(params.id!))
}
