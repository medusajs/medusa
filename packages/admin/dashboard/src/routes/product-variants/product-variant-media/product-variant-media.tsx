import { useParams } from "react-router-dom"

import { RouteFocusModal } from "../../../components/modals"
import {
  useProductVariant,
  useProductVariantImages,
} from "../../../hooks/api/products"
import { EditProductVariantMediaForm } from "./components/edit-product-variant-media-form"
import {
  ExtendedVariant,
  VARIANT_IMAGES_QUERY,
} from "../product-variant-detail/constants"

export const ProductVariantMedia = () => {
  const { id, variant_id } = useParams()

  const { variant, isFetching, isError, error } = useProductVariant(
    id!,
    variant_id!,
    {
      fields: "*product,*product.images",
    }
  )

  const {
    images,
    isFetching: isFetchingImages,
    isError: isImagesError,
    error: imagesError,
  } = useProductVariantImages(id!, variant_id!, VARIANT_IMAGES_QUERY)

  const ready = !isFetching && variant && !isFetchingImages && images

  if (isError) {
    throw error
  }

  if (isImagesError) {
    throw imagesError
  }

  return (
    <RouteFocusModal>
      {ready && (
        <EditProductVariantMediaForm
          variant={variant as ExtendedVariant}
          variantImages={images}
        />
      )}
    </RouteFocusModal>
  )
}
