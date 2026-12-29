import { LoaderFunctionArgs } from "react-router-dom"

import { assetsQueryKeys } from "../../../hooks/api/assets"
import { sdk } from "../../../lib/client"
import { queryClient } from "../../../lib/query-client"
import { buildAssetListParams } from "./query"

export const assetListLoader = async ({ request }: LoaderFunctionArgs) => {
  const searchParams = new URL(request.url).searchParams
  const query = buildAssetListParams({
    q: searchParams.get("q"),
    order: searchParams.get("order"),
    offset: searchParams.get("offset"),
  })

  return queryClient.ensureQueryData({
    queryKey: assetsQueryKeys.list(query),
    queryFn: async () => sdk.admin.asset.list(query),
  })
}
