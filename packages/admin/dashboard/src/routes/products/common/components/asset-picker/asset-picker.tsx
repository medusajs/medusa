import { HttpTypes } from "@medusajs/types"
import {
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePaginationState,
  DataTableRowSelectionState,
  Heading,
  useDataTable,
} from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { PermissionGuard } from "../../../../../components/common/permission-guard"
import {
  StackedFocusModal,
  useStackedModal,
} from "../../../../../components/modals"
import { useAssets } from "../../../../../hooks/api/assets"
import { AssetPreview } from "../../../../assets/common/components/asset-preview"
import { MediaSchema } from "../../../product-create/constants"

type Media = z.infer<typeof MediaSchema>

type AssetPickerProps = {
  /**
   * The form's current media. Assets that are already in it can't be picked.
   */
  media: Pick<Media, "url">[]
  append: (value: Media[]) => void
  onOpenChange?: (open: boolean) => void
}

const ASSET_PICKER_MODAL_ID = "asset-picker"
const PAGE_SIZE = 20

/**
 * A button that opens a modal to select existing assets as product images.
 */
export const AssetPicker = ({
  media,
  append,
  onOpenChange,
}: AssetPickerProps) => {
  const { t } = useTranslation()

  return (
    <PermissionGuard permission="file:read">
      <StackedFocusModal
        id={ASSET_PICKER_MODAL_ID}
        onOpenChangeCallback={onOpenChange}
      >
        <StackedFocusModal.Trigger asChild>
          <Button
            variant="secondary"
            size="small"
            type="button"
            className="w-full"
          >
            {t("assets.picker.action")}
          </Button>
        </StackedFocusModal.Trigger>
        <StackedFocusModal.Content className="flex flex-col overflow-hidden">
          <AssetPickerContent media={media} append={append} />
        </StackedFocusModal.Content>
      </StackedFocusModal>
    </PermissionGuard>
  )
}

const AssetPickerContent = ({
  media,
  append,
}: Omit<AssetPickerProps, "onOpenChange">) => {
  const { t } = useTranslation()
  const { setIsOpen } = useStackedModal()

  // The table's state isn't kept in the URL, as the edit media form blocks changes to the search params
  // while it has unsaved changes.
  const [search, setSearch] = useState("")
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })
  // Keeps the assets and not only their IDs, as the selection can span multiple pages.
  const [selected, setSelected] = useState<HttpTypes.AdminAsset[]>([])

  const { assets, count, isPending, isError, error } = useAssets(
    {
      access: "public",
      mime_type: { $like: "image/%" },
      q: search || undefined,
      limit: PAGE_SIZE,
      offset: pagination.pageIndex * PAGE_SIZE,
      order: "-created_at",
    },
    { placeholderData: keepPreviousData }
  )

  const addedUrls = new Set(media.map(({ url }) => url))
  const addedIds = new Set(
    (assets ?? []).filter(({ url }) => addedUrls.has(url)).map(({ id }) => id)
  )
  const rowSelection = Object.fromEntries(
    [...addedIds, ...selected.map(({ id }) => id)].map((id) => [id, true])
  )

  const handleRowSelectionChange = (state: DataTableRowSelectionState) => {
    setSelected((prev) => {
      const prevIds = new Set(prev.map(({ id }) => id))
      const isNew = ({ id }: HttpTypes.AdminAsset) =>
        state[id] && !prevIds.has(id) && !addedIds.has(id)

      return [
        ...prev.filter(({ id }) => state[id]),
        ...(assets ?? []).filter(isNew),
      ]
    })
  }

  const handleConfirm = () => {
    append(
      selected.map((asset) => ({
        id: asset.id,
        url: asset.url,
        filename: asset.filename,
        isThumbnail: false,
        file: null,
      }))
    )
    setIsOpen(ASSET_PICKER_MODAL_ID, false)
  }

  const instance = useDataTable({
    data: assets ?? [],
    columns: useColumns(),
    rowCount: count,
    getRowId: (row) => row.id,
    isLoading: isPending,
    search: { state: search, onSearchChange: setSearch },
    pagination: { state: pagination, onPaginationChange: setPagination },
    rowSelection: {
      state: rowSelection,
      onRowSelectionChange: handleRowSelectionChange,
      enableRowSelection: (row) => !addedIds.has(row.id),
    },
  })

  if (isError) {
    throw error
  }

  return (
    <>
      <StackedFocusModal.Header />
      <StackedFocusModal.Body className="flex-1 overflow-hidden">
        <DataTable instance={instance} className="h-full">
          <DataTable.Toolbar className="flex items-center justify-between gap-2">
            <div>
              <StackedFocusModal.Title asChild>
                <Heading>{t("assets.picker.header")}</Heading>
              </StackedFocusModal.Title>
              <StackedFocusModal.Description className="txt-small text-ui-fg-subtle">
                {t("assets.picker.subtitle")}
              </StackedFocusModal.Description>
            </div>
            <DataTable.Search placeholder={t("general.search")} />
          </DataTable.Toolbar>
          <DataTable.Table
            emptyState={{
              empty: {
                heading: t("general.noRecordsTitle"),
                description: t("general.noRecordsMessage"),
              },
              filtered: {
                heading: t("general.noResultsTitle"),
                description: t("general.noRecordsMessageFiltered"),
              },
            }}
          />
          <DataTable.Pagination
            translations={{
              of: t("general.of"),
              results: t("general.results"),
              pages: t("general.pages"),
              prev: t("general.prev"),
              next: t("general.next"),
            }}
          />
        </DataTable>
      </StackedFocusModal.Body>
      <StackedFocusModal.Footer>
        <div className="flex items-center justify-end gap-x-2">
          <StackedFocusModal.Close asChild>
            <Button size="small" variant="secondary" type="button">
              {t("actions.cancel")}
            </Button>
          </StackedFocusModal.Close>
          <Button
            size="small"
            type="button"
            onClick={handleConfirm}
            disabled={!selected.length}
          >
            {t("actions.add")}
          </Button>
        </div>
      </StackedFocusModal.Footer>
    </>
  )
}

const columnHelper = createDataTableColumnHelper<HttpTypes.AdminAsset>()

const useColumns = () => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      columnHelper.select(),
      columnHelper.accessor("filename", {
        header: t("assets.fields.filename"),
        cell: ({ row }) => (
          <div className="flex items-center gap-x-3 overflow-hidden">
            <AssetPreview asset={row.original} />
            <span className="truncate">{row.original.filename}</span>
          </div>
        ),
      }),
    ],
    [t]
  )
}
