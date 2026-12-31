// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { PropsWithChildren } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { assetsQueryKeys } from "../assets"
import {
  useCreateProduct,
  useDeleteProduct,
  useUpdateProduct,
  variantsQueryKeys,
} from "../products"

const { queryClient } = vi.hoisted(() => ({
  queryClient: { current: null as unknown as QueryClient },
}))

vi.mock("../../../lib/client", () => ({
  sdk: {
    admin: {
      product: {
        create: async () => ({}),
        update: async () => ({}),
        delete: async () => ({}),
      },
    },
  },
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

const assetKeys = [
  assetsQueryKeys.list({ limit: 20 }),
  assetsQueryKeys.detail("asset_1"),
  assetsQueryKeys.references("asset_1", { limit: 50 }),
]

const invalidated = () =>
  assetKeys.map((key) => queryClient.current.getQueryState(key)?.isInvalidated)

describe("product mutations", () => {
  beforeEach(() => {
    queryClient.current = new QueryClient()
    assetKeys.forEach((key) => queryClient.current.setQueryData(key, {}))
  })

  it("invalidates the assets when a product is created with images", async () => {
    const { result } = renderHook(() => useCreateProduct(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        title: "Shirt",
        images: [{ url: "https://example.com/shirt.png" }],
      })
    )

    expect(invalidated()).toEqual([true, true, true])
  })

  it("invalidates the assets when a product's images are updated", async () => {
    const { result } = renderHook(() => useUpdateProduct("prod_1"), { wrapper })

    await act(() => result.current.mutateAsync({ title: "Shirt" }))
    expect(invalidated()).toEqual([false, false, false])

    await act(() => result.current.mutateAsync({ images: [] }))
    expect(invalidated()).toEqual([true, true, true])
  })

  it("invalidates the variants when a product's images are updated", async () => {
    const variantKeys = [
      variantsQueryKeys.list({ productId: "prod_1" }),
      variantsQueryKeys.detail("variant_1"),
    ]
    variantKeys.forEach((key) => queryClient.current.setQueryData(key, {}))
    const variantsInvalidated = () =>
      variantKeys.map(
        (key) => queryClient.current.getQueryState(key)?.isInvalidated
      )
    const { result } = renderHook(() => useUpdateProduct("prod_1"), { wrapper })

    await act(() => result.current.mutateAsync({ title: "Shirt" }))
    expect(variantsInvalidated()).toEqual([false, false])

    await act(() => result.current.mutateAsync({ images: [] }))
    expect(variantsInvalidated()).toEqual([true, true])
  })

  it("invalidates the assets when a product is deleted", async () => {
    const { result } = renderHook(() => useDeleteProduct("prod_1"), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(invalidated()).toEqual([true, true, true])
  })
})
