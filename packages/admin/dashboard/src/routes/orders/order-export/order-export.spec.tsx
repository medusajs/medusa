import React from "react"
import { renderToString } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { OrderExport } from "./order-export"

const mocks = vi.hoisted(() => ({
  exportQuery: undefined as unknown,
  mutateAsync: vi.fn(),
  isViewConfigEnabled: false,
  buttonClicks: {} as Record<string, () => unknown>,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => ({
  Button: ({ children, onClick }: React.ComponentProps<"button">) => {
    if (typeof children === "string" && onClick) {
      mocks.buttonClicks[children] = onClick as () => unknown
    }
    return <button>{children}</button>
  },
  Heading: ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>,
  toast: {
    info: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock("../../../components/modals", () => {
  const Passthrough = ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  )

  return {
    RouteDrawer: Object.assign(Passthrough, {
      Header: Passthrough,
      Title: Passthrough,
      Description: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      Close: () => null,
    }),
    useRouteModal: () => ({ handleSuccess: vi.fn() }),
  }
})

vi.mock("./components/export-filters", () => ({
  ExportFilters: () => null,
}))

vi.mock("../../../providers/feature-flag-provider", () => ({
  useFeatureFlag: () => mocks.isViewConfigEnabled,
}))

vi.mock("../../../hooks/api", () => ({
  useExportOrders: (query: unknown) => {
    mocks.exportQuery = query
    return { mutateAsync: mocks.mutateAsync }
  },
}))

const exportAt = async (url: string) => {
  renderToString(
    <MemoryRouter initialEntries={[url]}>
      <OrderExport />
    </MemoryRouter>
  )

  await mocks.buttonClicks["actions.export"]()
}

describe("OrderExport", () => {
  afterEach(() => {
    mocks.mutateAsync.mockReset()
    mocks.exportQuery = undefined
    mocks.buttonClicks = {}
    mocks.isViewConfigEnabled = false
  })

  it("should send the order list filters from the URL with the export request", async () => {
    await exportAt(
      "/orders/export?q=1001&region_id=reg_1&created_at=%7B%22%24gte%22%3A%222024-01-01%22%7D"
    )

    expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.exportQuery).toEqual(
      expect.objectContaining({
        q: "1001",
        region_id: ["reg_1"],
        created_at: { $gte: "2024-01-01" },
      })
    )
  })

  it("should send the configurable order list filters from the URL with the export request", async () => {
    mocks.isViewConfigEnabled = true
    const params = new URLSearchParams({
      o_created_at: JSON.stringify({ $gte: "2024-01-01" }),
      o_q: "1001",
      "o_region.id": JSON.stringify(["reg_1"]),
      o_status: JSON.stringify(["pending"]),
      o_order: "-created_at",
      o_offset: "20",
    })

    await exportAt(`/orders/export?${params.toString()}`)

    expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.exportQuery).toEqual({
      q: "1001",
      created_at: { $gte: "2024-01-01" },
      region: { id: ["reg_1"] },
      status: ["pending"],
    })
  })
})
