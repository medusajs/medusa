import { useParams } from "react-router-dom"
import { MetadataForm } from "../../../components/forms/metadata-form/metadata-form"
import { useAsset, useUpdateAsset } from "../../../hooks/api/assets"

export const AssetMetadata = () => {
  const { id } = useParams()

  const { asset, isPending, isError, error } = useAsset(id!)

  const { mutateAsync, isPending: isMutating } = useUpdateAsset(id!)

  if (isError) {
    throw error
  }

  return (
    <MetadataForm
      metadata={asset?.metadata}
      hook={mutateAsync}
      isPending={isPending}
      isMutating={isMutating}
    />
  )
}
