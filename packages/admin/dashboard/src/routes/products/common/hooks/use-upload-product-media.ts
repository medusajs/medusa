import { assetsQueryKeys } from "../../../../hooks/api/assets"
import { sdk } from "../../../../lib/client"
import { queryClient } from "../../../../lib/query-client"

export type UploadedProductMedia = {
  url: string
}

/**
 * Returns a function that uploads files to use as product images. The results
 * are in the same order as the files.
 */
export const useUploadProductMedia = () => {
  return async (files: File[]): Promise<UploadedProductMedia[]> => {
    const { files: uploads } = await sdk.admin.upload.create({ files })
    queryClient.invalidateQueries({ queryKey: assetsQueryKeys.lists() })

    return uploads.map(({ url }) => ({ url }))
  }
}
