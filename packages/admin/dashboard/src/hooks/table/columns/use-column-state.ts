import { useState, useCallback, useMemo, useEffect, useRef } from "react"
import { HttpTypes } from "@medusajs/types"

type ViewConfiguration =
  HttpTypes.AdminViewConfigurationResponse["view_configuration"]

interface ColumnState {
  visibility: Record<string, boolean>
  order: string[]
}

interface UseColumnStateReturn {
  visibleColumns: Record<string, boolean>
  columnOrder: string[]
  columnState: ColumnState
  currentColumns: {
    visible: string[]
    order: string[]
  }
  setVisibleColumns: (visibility: Record<string, boolean>) => void
  setColumnOrder: (order: string[]) => void
  handleColumnVisibilityChange: (visibility: Record<string, boolean>) => void
  handleViewChange: (
    view: ViewConfiguration | null,
    apiColumns: HttpTypes.AdminColumn[]
  ) => void
  initializeColumns: (apiColumns: HttpTypes.AdminColumn[]) => void
}

export function useColumnState(
  apiColumns: HttpTypes.AdminColumn[] | undefined,
  activeView?: ViewConfiguration | null
): UseColumnStateReturn {
  // Initialize state lazily to avoid unnecessary re-renders
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(
    () => {
      if (apiColumns?.length && activeView?.configuration) {
        // If there's an active view, initialize with its configuration
        return getViewColumnVisibility(activeView.configuration, apiColumns)
      } else if (apiColumns?.length) {
        return getInitialColumnVisibility(apiColumns)
      }
      return {}
    }
  )

  const [columnOrder, setColumnOrder] = useState<string[]>(() => {
    if (activeView?.configuration?.column_order) {
      // If there's an active view, use its column order
      return getViewColumnOrder(activeView.configuration, apiColumns)
    } else if (apiColumns?.length) {
      return getInitialColumnOrder(apiColumns)
    }
    return []
  })

  const columnState = useMemo<ColumnState>(
    () => ({
      visibility: visibleColumns,
      order: columnOrder,
    }),
    [visibleColumns, columnOrder]
  )

  const currentColumns = useMemo(() => {
    const visible = Object.entries(visibleColumns)
      .filter(([_, isVisible]) => isVisible)
      .map(([field]) => field)

    return {
      visible,
      order: columnOrder,
    }
  }, [visibleColumns, columnOrder])

  const handleColumnVisibilityChange = useCallback(
    (visibility: Record<string, boolean>) => {
      setVisibleColumns(visibility)
    },
    []
  )

  const handleViewChange = useCallback(
    (view: ViewConfiguration | null, apiColumns: HttpTypes.AdminColumn[]) => {
      if (view?.configuration) {
        // Apply view configuration
        setVisibleColumns(
          getViewColumnVisibility(view.configuration, apiColumns)
        )
        setColumnOrder(getViewColumnOrder(view.configuration, apiColumns))
      } else {
        // Reset to default visibility when no view is selected
        setVisibleColumns(getInitialColumnVisibility(apiColumns))
        setColumnOrder(getInitialColumnOrder(apiColumns))
      }
    },
    []
  )

  const initializeColumns = useCallback(
    (apiColumns: HttpTypes.AdminColumn[]) => {
      // Only initialize if we don't already have column state
      if (Object.keys(visibleColumns).length === 0) {
        setVisibleColumns(getInitialColumnVisibility(apiColumns))
      }
      if (columnOrder.length === 0) {
        setColumnOrder(getInitialColumnOrder(apiColumns))
      }
    },
    []
  )

  // Track previous active view to detect changes
  const prevActiveViewRef = useRef<ViewConfiguration | null | undefined>(
    undefined
  )

  // Sync local state when active view changes
  useEffect(() => {
    if (apiColumns?.length) {
      // Check if this is a different view or an update to the same view
      const viewChanged = prevActiveViewRef.current?.id !== activeView?.id
      const viewUpdated =
        activeView &&
        prevActiveViewRef.current?.id === activeView.id &&
        prevActiveViewRef.current.updated_at !== activeView.updated_at

      if (viewChanged || viewUpdated) {
        if (activeView?.configuration) {
          // Apply the active view's configuration
          setVisibleColumns(
            getViewColumnVisibility(activeView.configuration, apiColumns)
          )
          setColumnOrder(
            getViewColumnOrder(activeView.configuration, apiColumns)
          )
        } else {
          // No active view - reset to defaults
          setVisibleColumns(getInitialColumnVisibility(apiColumns))
          setColumnOrder(getInitialColumnOrder(apiColumns))
        }
      }
    }

    prevActiveViewRef.current = activeView
  }, [activeView, apiColumns])

  return {
    visibleColumns,
    columnOrder,
    columnState,
    currentColumns,
    setVisibleColumns,
    setColumnOrder,
    handleColumnVisibilityChange,
    handleViewChange,
    initializeColumns,
  }
}

// Utility functions

const DEFAULT_COLUMN_ORDER = 500

type ViewColumnConfiguration = {
  visible_columns?: string[] | null
  column_order?: string[] | null
}

/**
 * A saved view lists every column that existed when it was saved in
 * `column_order`, hidden ones included. A column missing from that list was
 * added after the view was saved, so it falls back to its default visibility
 * instead of being treated as hidden.
 */
export function getViewColumnVisibility(
  configuration: ViewColumnConfiguration,
  apiColumns: HttpTypes.AdminColumn[]
): Record<string, boolean> {
  const visibleColumns = configuration.visible_columns ?? []
  const savedColumns = new Set(configuration.column_order ?? [])

  const visibility: Record<string, boolean> = {}

  apiColumns.forEach((column) => {
    if (visibleColumns.includes(column.field)) {
      visibility[column.field] = true
    } else if (savedColumns.has(column.field)) {
      visibility[column.field] = false
    } else {
      visibility[column.field] = column.default_visible ?? false
    }
  })

  return visibility
}

/**
 * Returns the saved column order, with columns added after the view was saved
 * appended in their default order.
 */
export function getViewColumnOrder(
  configuration: ViewColumnConfiguration,
  apiColumns: HttpTypes.AdminColumn[] | undefined
): string[] {
  const savedOrder = configuration.column_order ?? []

  if (!apiColumns?.length) {
    return savedOrder
  }

  const savedColumns = new Set(savedOrder)
  const newColumns = getInitialColumnOrder(apiColumns).filter(
    (field) => !savedColumns.has(field)
  )

  return [...savedOrder, ...newColumns]
}

/**
 * Gets the initial column visibility state from API columns
 */
function getInitialColumnVisibility(
  apiColumns: HttpTypes.AdminColumn[]
): Record<string, boolean> {
  if (!apiColumns || apiColumns.length === 0) {
    return {}
  }

  const visibility: Record<string, boolean> = {}

  apiColumns.forEach((column) => {
    visibility[column.field] = column.default_visible ?? true
  })

  return visibility
}

/**
 * Gets the initial column order from API columns
 */
function getInitialColumnOrder(apiColumns: HttpTypes.AdminColumn[]): string[] {
  if (!apiColumns || apiColumns.length === 0) {
    return []
  }

  const sortedColumns = [...apiColumns].sort((a, b) => {
    const orderA = a.default_order ?? DEFAULT_COLUMN_ORDER
    const orderB = b.default_order ?? DEFAULT_COLUMN_ORDER
    return orderA - orderB
  })

  return sortedColumns.map((col) => col.field)
}
