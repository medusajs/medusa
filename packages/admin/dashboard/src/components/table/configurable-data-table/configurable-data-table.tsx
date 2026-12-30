import { useMemo, useState } from "react"
import { HttpTypes } from "@medusajs/types"
import {
  Container,
  Button,
  DataTableRowData,
  DataTableRowSelectionState,
} from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { DataTable, DataTableProps } from "../../data-table"
import { SaveViewDialog } from "../save-view-dialog"
import { SaveViewDropdown } from "./save-view-dropdown"
import { useTableConfiguration } from "../../../hooks/table/use-table-configuration"
import { useConfigurableTableColumns } from "../../../hooks/table/columns/use-configurable-table-columns"
import { expandDottedKeys, parseFilterParam } from "../../../hooks/table/query"
import { useViewConfigurationPermissions } from "../../../hooks/use-resource-permissions"
import {
  createActionsColumn,
  createSelectColumn,
  TableAdapter,
} from "../../../lib/table/table-adapters"

type DataTableActionProps = {
  label: string
  disabled?: boolean
} & (
  | {
      to: string
    }
  | {
      onClick: () => void
    }
)

export interface ConfigurableDataTableProps<TData extends DataTableRowData> {
  adapter: TableAdapter<TData>
  heading?: string
  subHeading?: string
  pageSize?: number
  queryPrefix?: string
  layout?: "fill" | "auto"
  actions?: DataTableActionProps[]
}

export function ConfigurableDataTable<TData extends DataTableRowData>({
  adapter,
  heading,
  subHeading,
  pageSize: pageSizeProp,
  queryPrefix: queryPrefixProp,
  layout = "fill",
  actions,
}: ConfigurableDataTableProps<TData>) {
  const { t } = useTranslation()
  const { can: canManageSystemDefault } = useViewConfigurationPermissions()
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [editingView, setEditingView] = useState<any>(null)
  const [rowSelection, setRowSelection] = useState<DataTableRowSelectionState>(
    {}
  )

  const entity = adapter.entity
  const viewConfigKey = adapter.viewConfigurationKey ?? adapter.entity
  const entityName = adapter.entityName
  const pageSize = pageSizeProp || adapter.pageSize || 20
  const queryPrefix = queryPrefixProp || adapter.queryPrefix || ""

  // Inject virtual columns (selection + actions) as API-shaped columns so they
  // flow through column ordering/visibility state. Their default_order keeps
  // selection first and actions last.
  const extraColumns = useMemo(() => {
    const cols = [
      adapter.enableRowSelection ? createSelectColumn() : null,
      adapter.renderRowActions
        ? createActionsColumn(t("fields.actions"))
        : null,
    ].filter((c): c is HttpTypes.AdminColumn => c !== null)
    return cols.length ? cols : undefined
  }, [adapter, t])

  const {
    activeView,
    createView,
    updateView,
    isViewConfigEnabled,
    visibleColumns,
    columnOrder,
    currentColumns,
    setColumnOrder,
    handleColumnVisibilityChange,
    currentConfiguration,
    hasConfigurationChanged,
    handleClearConfiguration,
    isLoadingColumns,
    isLoadingFilterOptions,
    apiColumns,
    filters,
    requiredFields,
    queryParams,
  } = useTableConfiguration({
    entity,
    pageSize,
    queryPrefix,
    transformColumns: adapter.transformColumns,
    extraColumns,
    defaultFilters: adapter.defaultFilters,
    viewConfigurationKey: viewConfigKey,
  })

  const parsedQueryParams: Record<string, any> = { ...queryParams }
  filters.forEach((filter) => {
    const filterKey = filter.id
    if (!filterKey || parsedQueryParams[filterKey] === undefined) {
      return
    }
    const value = parseFilterParam(parsedQueryParams[filterKey])

    const paramKey = adapter.filterParamMap?.[filterKey] ?? filterKey
    if (paramKey !== filterKey) {
      delete parsedQueryParams[filterKey]
    }
    if (value === undefined) {
      delete parsedQueryParams[paramKey]
    } else {
      parsedQueryParams[paramKey] = value
    }
  })

  const searchParams = {
    ...expandDottedKeys(parsedQueryParams),
    fields: requiredFields,
    limit: pageSize,
    offset: parsedQueryParams.offset ? Number(parsedQueryParams.offset) : 0,
  }

  const generatedColumns = useConfigurableTableColumns(
    apiColumns || [],
    adapter
  )
  const columns = generatedColumns

  const handleSaveAsDefault = async () => {
    try {
      if (activeView?.is_system_default) {
        await updateView.mutateAsync({
          name: activeView.name || null,
          configuration: {
            visible_columns: currentColumns.visible,
            column_order: currentColumns.order,
            filters: currentConfiguration.filters || {},
            sorting: currentConfiguration.sorting || null,
            search: currentConfiguration.search || "",
          },
        })
      } else {
        await createView.mutateAsync({
          name: "Default",
          is_system_default: true,
          set_active: true,
          configuration: {
            visible_columns: currentColumns.visible,
            column_order: currentColumns.order,
            filters: currentConfiguration.filters || {},
            sorting: currentConfiguration.sorting || null,
            search: currentConfiguration.search || "",
          },
        })
      }
    } catch (_) {
      // Error is handled by the hook
    }
  }

  const handleUpdateExisting = async () => {
    if (!activeView) {
      return
    }

    try {
      await updateView.mutateAsync({
        name: activeView.name,
        configuration: {
          visible_columns: currentColumns.visible,
          column_order: currentColumns.order,
          filters: currentConfiguration.filters || {},
          sorting: currentConfiguration.sorting || null,
          search: currentConfiguration.search || "",
        },
      })
    } catch (_) {
      // Error is handled by the hook
    }
  }

  const handleSaveAsNew = () => {
    setSaveDialogOpen(true)
    setEditingView(null)
  }

  const canSaveAsDefault = canManageSystemDefault(
    activeView?.is_system_default ? "update" : "create"
  )

  // Filter bar content with save controls
  const filterBarContent = hasConfigurationChanged ? (
    <>
      <Button
        variant="secondary"
        size="small"
        type="button"
        onClick={handleClearConfiguration}
      >
        {t("actions.clear")}
      </Button>
      <SaveViewDropdown
        isDefaultView={activeView?.is_system_default || !activeView}
        currentViewId={activeView?.id}
        currentViewName={activeView?.name}
        onSaveAsDefault={canSaveAsDefault ? handleSaveAsDefault : undefined}
        onUpdateExisting={handleUpdateExisting}
        onSaveAsNew={handleSaveAsNew}
      />
    </>
  ) : null

  const tableProps: DataTableProps<TData> = {
    columns,
    filters,
    getRowId: adapter.getRowId || ((row: any) => row.id),
    enablePagination: true,
    enableSearch: true,
    pageSize,
    layout,
    heading:
      heading || entityName || (entity ? t(`${entity}.domain` as any) : ""),
    subHeading,
    enableColumnVisibility: isViewConfigEnabled,
    initialColumnVisibility: visibleColumns,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    columnOrder,
    onColumnOrderChange: setColumnOrder,
    enableViewSelector: isViewConfigEnabled,
    entity: viewConfigKey,
    currentColumns,
    filterBarContent,
    rowHref: adapter.getRowHref as ((row: any) => string) | undefined,
    emptyState: adapter.emptyState || {
      empty: {
        heading: t(
          `${entity}.list.noRecordsMessage` as any,
          "There are no records to show"
        ),
      },
    },
    prefix: queryPrefix,
    actions,
    commands: adapter.commands,
    rowSelection: adapter.enableRowSelection
      ? {
          state: rowSelection,
          onRowSelectionChange: setRowSelection,
          enableRowSelection: true,
        }
      : undefined,
  }

  return (
    <Container className="divide-y p-0">
      {isLoadingColumns ? (
        <DataTable {...tableProps} isLoading />
      ) : (
        <ConfigurableDataTableRows
          adapter={adapter}
          requiredFields={requiredFields}
          searchParams={searchParams}
          isLoadingFilterOptions={isLoadingFilterOptions}
          tableProps={tableProps}
        />
      )}

      {saveDialogOpen && (
        <SaveViewDialog
          entity={viewConfigKey}
          currentColumns={currentColumns}
          currentConfiguration={currentConfiguration}
          editingView={editingView}
          onClose={() => {
            setSaveDialogOpen(false)
            setEditingView(null)
          }}
          onSaved={() => {
            setSaveDialogOpen(false)
            setEditingView(null)
          }}
        />
      )}
    </Container>
  )
}

// Mounted only once the columns have loaded, so `useData` never runs with
// empty `fields`, which the API treats as "return only the id".
function ConfigurableDataTableRows<TData extends DataTableRowData>({
  adapter,
  requiredFields,
  searchParams,
  isLoadingFilterOptions,
  tableProps,
}: {
  adapter: TableAdapter<TData>
  requiredFields: string
  searchParams: Record<string, any>
  isLoadingFilterOptions: boolean
  tableProps: DataTableProps<TData>
}) {
  const fetchResult = adapter.useData(requiredFields, searchParams)

  if (fetchResult.isError) {
    throw fetchResult.error
  }

  return (
    <DataTable
      {...tableProps}
      data={fetchResult.data || []}
      rowCount={fetchResult.count}
      isLoading={fetchResult.isLoading || isLoadingFilterOptions}
    />
  )
}
