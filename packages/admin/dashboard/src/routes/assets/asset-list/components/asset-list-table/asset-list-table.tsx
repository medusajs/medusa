import { Button, Container, Heading } from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { _DataTable } from "../../../../../components/table/data-table"
import { useAssets } from "../../../../../hooks/api/assets"
import { useDataTable } from "../../../../../hooks/use-data-table"
import { useQueryParams } from "../../../../../hooks/use-query-params"
import { useResourcePermissions } from "../../../../../hooks/use-resource-permissions"
import {
  ASSET_PAGE_SIZE,
  ASSET_QUERY_KEYS,
  buildAssetListParams,
} from "../../query"
import { useAssetTableColumns } from "./use-asset-table-columns"

export const AssetListTable = () => {
  const { t } = useTranslation()
  const { canCreate } = useResourcePermissions("file")
  const raw = useQueryParams([...ASSET_QUERY_KEYS])

  const {
    assets,
    count,
    active_provider_id = "",
    isPending,
    isError,
    error,
  } = useAssets(buildAssetListParams(raw), {
    placeholderData: keepPreviousData,
  })

  const columns = useAssetTableColumns(active_provider_id)

  const { table } = useDataTable({
    data: assets,
    count,
    columns,
    getRowId: (row) => row.id,
    pageSize: ASSET_PAGE_SIZE,
  })

  if (isError) {
    throw error
  }

  return (
    <Container className="divide-y px-0 py-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading>{t("assets.domain")}</Heading>
        {canCreate && (
          <Button variant="secondary" size="small" asChild>
            <Link to="create">{t("assets.create.action")}</Link>
          </Button>
        )}
      </div>
      <_DataTable
        table={table}
        queryObject={raw}
        isLoading={isPending}
        columns={columns}
        pageSize={ASSET_PAGE_SIZE}
        count={count}
        navigateTo={(row) => row.original.id}
        search
        pagination
        orderBy={[
          { key: "filename", label: t("assets.fields.filename") },
          { key: "created_at", label: t("fields.createdAt") },
        ]}
      />
    </Container>
  )
}
