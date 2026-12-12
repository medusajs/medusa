// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { createElement, PropsWithChildren } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { queryClient, sdkMock } = vi.hoisted(() => ({
  queryClient: { current: null as any },
  sdkMock: {
    admin: {
      inventoryItem: {
        deleteLevel: vi.fn(),
        updateLevel: vi.fn(),
        batchInventoryItemsLocationLevels: vi.fn(),
      },
    },
  },
}))

vi.mock("../../../lib/client", () => ({ sdk: sdkMock }))
vi.mock("../../../lib/query-client", () => ({
  get queryClient() {
    return queryClient.current
  },
}))
vi.mock("../products", () => ({
  variantsQueryKeys: {
    lists: () => ["variants", "list"],
    details: () => ["variants", "detail"],
  },
}))

import {
  inventoryItemLevelsQueryKeys,
  useBatchInventoryItemsLocationLevels,
  useDeleteInventoryItemLevel,
  useUpdateInventoryLevel,
} from "../inventory"

const listKey = inventoryItemLevelsQueryKeys.list({
  fields: "id,location_id",
  inventoryItemId: "iitem_1",
})

describe("inventory level mutations", () => {
  const wrapper = ({ children }: PropsWithChildren) =>
    createElement(
      QueryClientProvider,
      { client: queryClient.current },
      children
    )

  beforeEach(() => {
    queryClient.current = new QueryClient()
    queryClient.current.setQueryData(listKey, { inventory_levels: [] })
    vi.resetAllMocks()
  })

  const isInvalidated = () =>
    queryClient.current.getQueryState(listKey)?.isInvalidated

  it("invalidates the levels list when a level is updated", async () => {
    sdkMock.admin.inventoryItem.updateLevel.mockResolvedValue({})
    const { result } = renderHook(
      () => useUpdateInventoryLevel("iitem_1", "sloc_1"),
      { wrapper }
    )

    await act(() => result.current.mutateAsync({ stocked_quantity: 5 }))

    expect(isInvalidated()).toBe(true)
  })

  it("invalidates the levels list when a level is deleted", async () => {
    sdkMock.admin.inventoryItem.deleteLevel.mockResolvedValue({})
    const { result } = renderHook(
      () => useDeleteInventoryItemLevel("iitem_1", "sloc_1"),
      { wrapper }
    )

    await act(() => result.current.mutateAsync())

    expect(isInvalidated()).toBe(true)
  })

  it("invalidates the levels list after a bulk stock update", async () => {
    sdkMock.admin.inventoryItem.batchInventoryItemsLocationLevels.mockResolvedValue(
      {}
    )
    const { result } = renderHook(
      () => useBatchInventoryItemsLocationLevels(),
      {
        wrapper,
      }
    )

    await act(() => result.current.mutateAsync({ update: [] } as any))

    expect(isInvalidated()).toBe(true)
  })
})
