import { TFunction } from "i18next"

export const getReferenceModelName = (reference: string): string =>
  reference.replace(/_/g, " ")

/**
 * Describes how many records of each data model use an asset, such as
 * "2 product images, 1 brand". Models without a translation under
 * `assets.references.models` are shown by their name.
 */
export const formatReferenceCounts = (
  referenceCounts: Record<string, number> | undefined,
  t: TFunction
): string =>
  Object.entries(referenceCounts ?? {})
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .map(([reference, count]) =>
      t(
        [
          // The cast satisfies the typed keys. Other models fall back to the next key.
          `assets.references.models.${reference as "product_image"}`,
          "assets.references.otherModel",
        ],
        { count, name: getReferenceModelName(reference) }
      )
    )
    .join(", ")
