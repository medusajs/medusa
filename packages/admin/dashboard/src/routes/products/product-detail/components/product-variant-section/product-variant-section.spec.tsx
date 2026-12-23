// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { ProductVariantSection } from "./product-variant-section"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams()],
}))

vi.mock("@medusajs/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@medusajs/ui")>()

  return {
    ...actual,
    usePrompt: () => async () => true,
    toast: {
      ...actual.toast,
      error: mocks.toastError,
    },
  }
})

vi.mock("../../../../../components/data-table", () => ({
  DataTable: ({
    data,
    columns,
  }: {
    data: HttpTypes.AdminProductVariant[]
    columns: { id?: string; meta?: { ___actions?: Function } }[]
  }) => {
    const actionColumn = columns.find((column) => column.id === "action")

    return (
      <>
        {data.flatMap((variant) => {
          const ctx = { row: { original: variant } }
          const groups = actionColumn!.meta!.___actions!(ctx) as {
            label: string
            onClick: (ctx: unknown) => void
          }[][]

          return groups.flat().map((action) => (
            <button key={action.label} onClick={() => action.onClick(ctx)}>
              {action.label}
            </button>
          ))
        })}
      </>
    )
  },
}))

vi.mock(
  "../../../../../components/data-table/helpers/general/use-data-table-date-filters",
  () => ({
    useDataTableDateFilters: () => [],
  })
)

vi.mock(
  "../../../../../components/table/table-cells/product/variant-inventory-cell",
  () => ({
    VariantInventoryCell: () => null,
  })
)

vi.mock("../../../../../components/common/thumbnail", () => ({
  Thumbnail: () => null,
}))

vi.mock("../../../../../hooks/api/products", () => ({
  useDeleteVariantLazy: () => ({ mutateAsync: mocks.mutateAsync }),
  useProductVariants: () => ({
    variants: [{ id: "variant_1", title: "Variant", options: [] }],
    count: 1,
    isPending: false,
    isError: false,
    error: null,
  }),
}))

vi.mock("../../../../../hooks/use-query-params", () => ({
  useQueryParams: () => ({}),
}))

vi.mock("../../../../../providers/permissions-provider", () => ({
  usePermissions: () => ({
    hasAllPermissions: (permissions: string[]) =>
      permissions.includes("product_variant:delete") &&
      !permissions.includes("product_variant:create"),
  }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  useInventoryLevelPermissions: () => ({ canRead: false }),
  useCanOpenTranslations: () => false,
}))

const product = {
  id: "prod_1",
  options: [],
} as unknown as HttpTypes.AdminProduct

describe("ProductVariantSection", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("shows the error in a toast when deleting a variant from the table fails", async () => {
    mocks.mutateAsync.mockImplementation(
      async (_values: unknown, options?: { onError?: (e: Error) => void }) => {
        options?.onError?.(new Error("Not allowed"))
      }
    )

    render(<ProductVariantSection product={product} />)

    fireEvent.click(screen.getByRole("button", { name: "actions.delete" }))

    await waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledWith(
        { variantId: "variant_1" },
        expect.anything()
      )
      expect(mocks.toastError).toHaveBeenCalledWith("Not allowed")
    })
  })
})
