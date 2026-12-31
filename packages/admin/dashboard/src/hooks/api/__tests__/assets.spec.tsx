// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { PropsWithChildren } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { assetsQueryKeys, useDeleteAssetReference } from "../assets"
import { productsQueryKeys, variantsQueryKeys } from "../products"

const { queryClient } = vi.hoisted(() => ({
  queryClient: { current: null as unknown as QueryClient },
}))

vi.mock("../../../lib/client", () => ({
  sdk: { admin: { asset: { deleteReference: async () => ({}) } } },
}))
vi.mock("../../../lib/query-client", () => ({
  get queryClient() {
    return queryClient.current
  },
}))

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient.current}>
    {children}
  </QueryClientProvider>
)

describe("useDeleteAssetReference", () => {
  beforeEach(() => {
    queryClient.current = new QueryClient()
  })

  it.each([
    ["asset references", assetsQueryKeys.references("asset_1", { limit: 50 })],
    ["product lists", productsQueryKeys.list({ limit: 20 })],
    ["product details", productsQueryKeys.detail("prod_1")],
    ["variant lists", variantsQueryKeys.list({ productId: "prod_1" })],
    ["variant details", variantsQueryKeys.detail("variant_1")],
  ])("invalidates the %s", async (_, key) => {
    queryClient.current.setQueryData(key, {})
    const { result } = renderHook(() => useDeleteAssetReference("asset_1"), {
      wrapper,
    })

    await act(() => result.current.mutateAsync("assetref_1"))

    expect(queryClient.current.getQueryState(key)?.isInvalidated).toBe(true)
  })
})
