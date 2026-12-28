// @vitest-environment jsdom
import React from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ApiKeyManagementList } from "../api-key-management/api-key-management-list/api-key-management-list"
import { CollectionList } from "../collections/collection-list/collection-list"
import { CustomerGroupsList } from "../customer-groups/customer-group-list/customer-group-list"
import { CustomersList } from "../customers/customer-list/customer-list"
import { PriceListList } from "../price-lists/price-list-list/price-list-list"
import { ProductOptionList } from "../product-options/product-option-list/product-option-list"
import { ProductList } from "../products/product-list/product-list"
import { PromotionsList } from "../promotions/promotion-list/promotions-list"
import { RegionList } from "../regions/region-list/region-list"
import { UserList } from "../users/user-list/user-list"

const mocks = vi.hoisted(() => ({
  viewConfigurations: false,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}))

vi.mock("../../components/layout-composer", async () => {
  const { Outlet } =
    await vi.importActual<typeof import("react-router-dom")>(
      "react-router-dom"
    )
  const LayoutComposer = ({
    sections,
    hasOutlet = true,
  }: {
    sections: { main: React.ReactNode }
    hasOutlet?: boolean
  }) => (
    <>
      {sections.main}
      {hasOutlet && <Outlet />}
    </>
  )
  LayoutComposer.Entry = function Entry({
    children,
  }: {
    children: React.ReactNode
  }) {
    return <>{children}</>
  }
  return { LayoutComposer }
})

vi.mock("../../providers/feature-flag-provider", () => ({
  useFeatureFlag: () => mocks.viewConfigurations,
}))

vi.mock("../../components/table/configurable-data-table", () => ({
  ConfigurableDataTable: () => null,
}))

vi.mock("../../components/table/data-table", () => ({
  _DataTable: () => null,
}))

vi.mock("../../hooks/use-data-table", () => ({
  useDataTable: () => ({ table: {} }),
}))

vi.mock("../../hooks/use-resource-permissions", () => {
  const permissions = () => ({ canCreate: true, canUpdate: true })
  return {
    useResourcePermissions: permissions,
    useProductPermissions: permissions,
    usePromotionPermissions: permissions,
  }
})

vi.mock("../../hooks/api/products", () => ({
  useProducts: () => ({ products: [], count: 0 }),
}))
vi.mock("../../hooks/table/columns/use-product-table-columns", () => ({
  useProductTableColumns: () => [],
}))
vi.mock("../../hooks/table/filters/use-product-table-filters", () => ({
  useProductTableFilters: () => [],
}))
vi.mock("../../hooks/table/query/use-product-table-query", () => ({
  useProductTableQuery: () => ({ searchParams: {}, raw: {} }),
}))

vi.mock("../../hooks/api/promotions", () => ({
  usePromotions: () => ({ promotions: [], count: 0 }),
}))
vi.mock("../../hooks/table/columns/use-promotion-table-columns", () => ({
  usePromotionTableColumns: () => [],
}))
vi.mock("../../hooks/table/filters/use-promotion-table-filters", () => ({
  usePromotionTableFilters: () => [],
}))
vi.mock("../../hooks/table/query/use-promotion-table-query", () => ({
  usePromotionTableQuery: () => ({ searchParams: {}, raw: {} }),
}))

vi.mock(
  "../products/product-list/components/product-list-table/product-table-adapter",
  () => ({ useProductTableAdapter: () => ({}) })
)
vi.mock(
  "../promotions/promotion-list/components/promotion-list-table/promotion-table-adapter",
  () => ({ usePromotionTableAdapter: () => ({}) })
)
vi.mock(
  "../customers/customer-list/components/customer-list-table/customer-table-adapter",
  () => ({ useCustomerTableAdapter: () => ({}) })
)
vi.mock(
  "../price-lists/price-list-list/components/price-list-list-table/price-list-table-adapter",
  () => ({ usePriceListTableAdapter: () => ({}) })
)
vi.mock(
  "../regions/region-list/components/region-list-table/region-table-adapter",
  () => ({ useRegionTableAdapter: () => ({}) })
)
vi.mock(
  "../product-options/product-option-list/components/product-option-list-table/product-option-table-adapter",
  () => ({ useProductOptionTableAdapter: () => ({}) })
)
vi.mock(
  "../collections/collection-list/components/collection-list-table/collection-table-adapter",
  () => ({ useCollectionTableAdapter: () => ({}) })
)
vi.mock(
  "../api-key-management/api-key-management-list/components/api-key-management-list-table/api-key-table-adapter",
  () => ({ useApiKeyTableAdapter: () => ({}) })
)
vi.mock(
  "../users/user-list/components/user-list-table/user-table-adapter",
  () => ({ useUserTableAdapter: () => ({}) })
)
vi.mock(
  "../customer-groups/customer-group-list/components/customer-group-list-table/customer-group-table-adapter",
  () => ({ useCustomerGroupTableAdapter: () => ({}) })
)

const renderChildRoute = (Page: React.ComponentType, path: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path,
            element: <Page />,
            children: [{ path: "create", element: <div role="dialog" /> }],
          },
        ],
        { initialEntries: [`${path}/create`] }
      )}
    />
  )

describe("list pages", () => {
  afterEach(() => {
    cleanup()
    mocks.viewConfigurations = false
  })

  describe.each([
    ["products", ProductList, "/products"],
    ["promotions", PromotionsList, "/promotions"],
  ] as const)("%s", (_, Page, path) => {
    it("renders a child route once", () => {
      renderChildRoute(Page, path)

      expect(screen.getAllByRole("dialog")).toHaveLength(1)
    })

    it("renders a child route once with view configurations enabled", () => {
      mocks.viewConfigurations = true

      renderChildRoute(Page, path)

      expect(screen.getAllByRole("dialog")).toHaveLength(1)
    })
  })

  describe.each([
    ["customers", CustomersList, "/customers"],
    ["customer groups", CustomerGroupsList, "/customer-groups"],
    ["price lists", PriceListList, "/price-lists"],
    ["regions", RegionList, "/settings/regions"],
    ["product options", ProductOptionList, "/settings/product-options"],
    ["collections", CollectionList, "/collections"],
    [
      "api keys",
      ApiKeyManagementList,
      "/settings/publishable-api-keys",
    ],
    ["users", UserList, "/settings/users"],
  ] as const)("%s", (_, Page, path) => {
    it("renders a child route once with view configurations enabled", () => {
      mocks.viewConfigurations = true

      renderChildRoute(Page, path)

      expect(screen.getAllByRole("dialog")).toHaveLength(1)
    })
  })
})
