import { TriangleRightMini, XMark } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Container, Heading, Text, toast, usePrompt } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { ActionMenu } from "../../../../../components/common/action-menu"
import { Skeleton } from "../../../../../components/common/skeleton"
import { Thumbnail } from "../../../../../components/common/thumbnail"
import {
  useAssetReferences,
  useDeleteAssetReference,
} from "../../../../../hooks/api/assets"
import { useResourcePermissions } from "../../../../../hooks/use-resource-permissions"
import { getReferenceModelName } from "../../../common/format-reference-counts"

// Every field has a modifier, so they're added to the default fields instead of replacing them.
const ASSET_REFERENCES_QUERY = {
  fields:
    "+product_image.id,+product_image.product.id,+product_image.product.title,+product_image.product.thumbnail",
  limit: 50,
}

type ReferencedProduct = NonNullable<
  NonNullable<HttpTypes.AdminAssetReference["product_image"]>["product"]
>

type AssetUsageSectionProps = {
  asset: HttpTypes.AdminAsset
}

export const AssetUsageSection = ({ asset }: AssetUsageSectionProps) => {
  const { t } = useTranslation()
  const { references, count, isError, error } = useAssetReferences(
    asset.id,
    ASSET_REFERENCES_QUERY
  )

  if (isError && !references) {
    throw error
  }

  // The asset has one reference per image, so a product can have many.
  const products = new Map<
    string,
    { product: ReferencedProduct; referenceIds: string[] }
  >()
  references?.forEach(({ id, product_image }) => {
    const product = product_image?.product
    if (!product) {
      return
    }

    const entry = products.get(product.id) ?? { product, referenceIds: [] }
    entry.referenceIds.push(id)
    products.set(product.id, entry)
  })

  // Includes product images whose product couldn't be loaded, such as when the user can't read products.
  const otherReferences = references?.filter(
    ({ product_image }) => !product_image?.product
  )
  const remainingCount = (count ?? 0) - (references?.length ?? 0)
  const isEmpty = references?.length === 0

  return (
    <Container className="p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("assets.usedBy.header")}</Heading>
      </div>
      {isEmpty ? (
        <Text size="small" className="text-ui-fg-subtle px-6 pb-4">
          {t("assets.usedBy.empty")}
        </Text>
      ) : (
        <div className="txt-small flex flex-col gap-2 px-2 pb-2">
          {[...products.values()].map(({ product, referenceIds }) => (
            <ProductReference
              key={product.id}
              assetId={asset.id}
              product={product}
              referenceIds={referenceIds}
            />
          ))}
          {otherReferences?.map((reference) => (
            <OtherReference
              key={reference.id}
              assetId={asset.id}
              reference={reference}
            />
          ))}
          {remainingCount > 0 && (
            <Text size="small" className="text-ui-fg-muted px-4 py-1">
              {t("assets.usedBy.more", { count: remainingCount })}
            </Text>
          )}
          {!references && <Skeleton className="h-12 w-full rounded-md" />}
        </div>
      )}
    </Container>
  )
}

const UnlinkMenu = ({
  assetId,
  referenceIds,
  warning,
  successMessage,
}: {
  assetId: string
  referenceIds: string[]
  warning: string
  successMessage: string
}) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { mutateAsync } = useDeleteAssetReference(assetId)

  const handleUnlink = async () => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: warning,
      confirmText: t("assets.usedBy.unlink.action"),
      cancelText: t("actions.cancel"),
    })

    if (!confirmed) {
      return
    }

    try {
      for (const referenceId of referenceIds) {
        await mutateAsync(referenceId)
      }
      toast.success(successMessage)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            {
              icon: <XMark />,
              label: t("assets.usedBy.unlink.action"),
              onClick: handleUnlink,
            },
          ],
        },
      ]}
    />
  )
}

const OtherReference = ({
  assetId,
  reference,
}: {
  assetId: string
  reference: HttpTypes.AdminAssetReference
}) => {
  const { t } = useTranslation()
  const { canUpdate } = useResourcePermissions("file")
  const name = getReferenceModelName(reference.reference)

  return (
    <div className="bg-ui-bg-component shadow-elevation-card-rest flex items-center gap-3 rounded-md px-4 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-ui-fg-base truncate">{name}</span>
        <span className="text-ui-fg-subtle truncate">
          {reference.reference_id}
        </span>
      </div>
      {canUpdate && (
        <UnlinkMenu
          assetId={assetId}
          referenceIds={[reference.id]}
          warning={
            // Shown here when its product couldn't be loaded. Its image is removed from the product too.
            reference.reference === "product_image"
              ? t("assets.usedBy.unlink.productImageWarning")
              : t("assets.usedBy.unlink.referenceWarning", { name })
          }
          successMessage={t("assets.usedBy.unlink.referenceSuccessToast")}
        />
      )}
    </div>
  )
}

const ProductReference = ({
  assetId,
  product,
  referenceIds,
}: {
  assetId: string
  product: ReferencedProduct
  referenceIds: string[]
}) => {
  const { t } = useTranslation()
  const { canUpdate } = useResourcePermissions("file")

  return (
    <div className="bg-ui-bg-component shadow-elevation-card-rest hover:bg-ui-bg-component-hover flex items-center gap-3 rounded-md px-4 py-2 transition-colors">
      <Link
        to={`/products/${product.id}`}
        className="focus-visible:shadow-borders-focus flex min-w-0 flex-1 items-center gap-3 rounded-md outline-hidden"
      >
        <Thumbnail src={product.thumbnail} />
        <span className="text-ui-fg-base flex-1 truncate font-medium">
          {product.title}
        </span>
      </Link>
      {canUpdate ? (
        <UnlinkMenu
          assetId={assetId}
          referenceIds={referenceIds}
          warning={t("assets.usedBy.unlink.productWarning", {
            title: product.title,
          })}
          successMessage={t("assets.usedBy.unlink.successToast", {
            title: product.title,
          })}
        />
      ) : (
        <TriangleRightMini className="text-ui-fg-muted rtl:rotate-180" />
      )}
    </div>
  )
}
