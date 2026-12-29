// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { PropsWithChildren } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useDeleteAssetAction } from "./use-delete-asset-action"

const mocks = vi.hoisted(() => ({
  prompt: vi.fn(),
  deleteAsset: vi.fn(),
  onDeleted: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@medusajs/ui", () => ({
  toast: mocks.toast,
  usePrompt: () => mocks.prompt,
}))

vi.mock("../../../../lib/client", () => ({
  sdk: { admin: { upload: { delete: mocks.deleteAsset } } },
}))

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
)

const runDelete = () =>
  renderHook(
    () =>
      useDeleteAssetAction({
        asset: { id: "asset_1", file_id: "shirt-1.png", filename: "shirt.png" },
        onDeleted: mocks.onDeleted,
      }),
    { wrapper }
  ).result.current()

describe("useDeleteAssetAction", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.prompt.mockResolvedValue(true)
    mocks.deleteAsset.mockResolvedValue({ deleted: true })
  })

  it("deletes the asset's file once confirmed", async () => {
    await runDelete()

    expect(mocks.deleteAsset).toHaveBeenCalledWith("shirt-1.png")
    expect(mocks.toast.success).toHaveBeenCalledWith(
      "assets.delete.successToast"
    )
    expect(mocks.onDeleted).toHaveBeenCalledTimes(1)
  })

  it("shows the server's message when the asset is in use", async () => {
    mocks.deleteAsset.mockRejectedValue(new Error("asset_1 is in use"))

    await runDelete()

    expect(mocks.toast.error).toHaveBeenCalledWith("asset_1 is in use")
    expect(mocks.toast.success).not.toHaveBeenCalled()
    expect(mocks.onDeleted).not.toHaveBeenCalled()
  })

  it("does nothing when canceled", async () => {
    mocks.prompt.mockResolvedValue(false)

    await runDelete()

    expect(mocks.deleteAsset).not.toHaveBeenCalled()
    expect(mocks.toast.success).not.toHaveBeenCalled()
    expect(mocks.onDeleted).not.toHaveBeenCalled()
  })
})
