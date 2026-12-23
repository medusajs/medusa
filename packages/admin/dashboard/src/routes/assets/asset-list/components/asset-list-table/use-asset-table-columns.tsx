import { HttpTypes } from "@medusajs/types"
import { createColumnHelper } from "@tanstack/react-table"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { TruncatedText } from "../../../../../components/common/truncated-text"
import { DataTableFeatures } from "../../../../../components/table/data-table/data-table-features"
import { DateCell } from "../../../../../components/table/table-cells/common/date-cell"
import { TextCell } from "../../../../../components/table/table-cells/common/text-cell"
import { formatFileSize } from "../../../../../lib/format-file-size"
import { AssetActionMenu } from "../../../common/components/asset-action-menu"
import { AssetPreview } from "../../../common/components/asset-preview"
import { AssetProviderBadge } from "../../../common/components/asset-provider-badge"
import { formatReferenceCounts } from "../../../common/format-reference-counts"

const columnHelper = createColumnHelper<
  DataTableFeatures,
  HttpTypes.AdminAsset
>()

export const useAssetTableColumns = (activeProviderId: string) => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      columnHelper.accessor("filename", {
        header: () => t("assets.fields.filename"),
        cell: ({ row }) => (
          <div className="flex size-full max-w-[400px] items-center gap-x-3 overflow-hidden">
            <AssetPreview asset={row.original} />
            <TruncatedText text={row.original.filename} />
            <AssetProviderBadge
              asset={row.original}
              activeProviderId={activeProviderId}
            />
          </div>
        ),
      }),
      columnHelper.accessor("mime_type", {
        header: () => t("fields.type"),
        cell: ({ getValue }) => <TextCell text={getValue()} />,
      }),
      columnHelper.accessor("size", {
        header: () => t("assets.fields.size"),
        cell: ({ getValue }) => <TextCell text={formatFileSize(getValue())} />,
      }),
      columnHelper.accessor("reference_counts", {
        header: () => t("assets.usedBy.header"),
        cell: ({ getValue }) => (
          <TextCell text={formatReferenceCounts(getValue(), t)} />
        ),
      }),
      columnHelper.accessor("created_at", {
        header: () => t("fields.createdAt"),
        cell: ({ getValue }) => <DateCell date={getValue()} />,
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => (
          <AssetActionMenu
            asset={row.original}
            activeProviderId={activeProviderId}
            editTo={`${row.original.id}/edit`}
          />
        ),
      }),
    ],
    [t, activeProviderId]
  )
}
