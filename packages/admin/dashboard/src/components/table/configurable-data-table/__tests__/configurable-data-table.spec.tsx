// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TableAdapter } from "../../../../lib/table/table-adapters"
import { ConfigurableDataTable } from "../configurable-data-table"

const { tableConfiguration } = vi.hoisted(() => ({
  tableConfiguration: { isLoadingColumns: true, requiredFields: "" },
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("../../../../hooks/use-resource-permissions", () => ({
  useViewConfigurationPermissions: () => ({ can: () => true }),
}))

vi.mock(
  "../../../../hooks/table/columns/use-configurable-table-columns",
  () => ({
    useConfigurableTableColumns: () => [],
  })
)

vi.mock("../../../../hooks/table/use-table-configuration", () => ({
  useTableConfiguration: () => ({
    activeView: null,
    isViewConfigEnabled: false,
    visibleColumns: {},
    columnOrder: [],
    currentColumns: { visible: [], order: [] },
    setColumnOrder: vi.fn(),
    handleColumnVisibilityChange: vi.fn(),
    currentConfiguration: {},
    hasConfigurationChanged: false,
    handleClearConfiguration: vi.fn(),
    isLoadingFilterOptions: false,
    apiColumns: [],
    filters: [],
    queryParams: {},
    ...tableConfiguration,
  }),
}))

vi.mock("../../../data-table", () => ({
  DataTable: ({
    data,
    isLoading,
  }: {
    data?: { id: string }[]
    isLoading?: boolean
  }) => (
    <div data-testid="table" data-loading={String(!!isLoading)}>
      {(data ?? []).map((row) => (
        <div key={row.id} data-testid="row" />
      ))}
    </div>
  ),
}))

const createAdapter = () => {
  const useData = vi.fn(() => ({
    data: [{ id: "promo_1" }],
    count: 1,
    isLoading: false,
    isError: false,
    error: null,
  }))

  return {
    adapter: { entity: "promotions", useData } as unknown as TableAdapter<{
      id: string
    }>,
    useData,
  }
}

describe("ConfigurableDataTable", () => {
  afterEach(() => {
    cleanup()
  })

  it("should not fetch or render rows while the columns are loading", () => {
    tableConfiguration.isLoadingColumns = true
    tableConfiguration.requiredFields = ""
    const { adapter, useData } = createAdapter()

    render(<ConfigurableDataTable adapter={adapter} />)

    expect(useData).not.toHaveBeenCalled()
    expect(screen.queryAllByTestId("row")).toHaveLength(0)
    expect(screen.getByTestId("table").dataset.loading).toBe("true")
  })

  it("should fetch with the required fields once the columns have loaded", () => {
    tableConfiguration.isLoadingColumns = false
    tableConfiguration.requiredFields = "id,code,status"
    const { adapter, useData } = createAdapter()

    render(<ConfigurableDataTable adapter={adapter} />)

    expect(useData).toHaveBeenCalledWith(
      "id,code,status",
      expect.objectContaining({ fields: "id,code,status" })
    )
    expect(screen.queryAllByTestId("row")).toHaveLength(1)
  })
})
