// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { PropsWithChildren } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { useDeleteUnusedAssetsPrompt } from "./use-delete-unused-assets-prompt"

const mocks = vi.hoisted(() => ({
  deniedPermissions: [] as string[],
  prompt: vi.fn(),
  retrieve: vi.fn(),
  deleteFile: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => {
      return options?.count !== undefined ? `${key}:${options.count}` : key
    },
  }),
}))

vi.mock("@medusajs/ui", () => ({
  toast: mocks.toast,
  usePrompt: () => mocks.prompt,
}))

vi.mock("../../../../lib/client", () => ({
  sdk: {
    admin: {
      asset: { retrieve: mocks.retrieve },
      upload: { delete: mocks.deleteFile },
    },
  },
}))

vi.mock("../../../../providers/permissions-provider", () => ({
  usePermissions: () => ({
    hasAllPermissions: (permissions: string[]) =>
      permissions.every((p) => !mocks.deniedPermissions.includes(p)),
  }),
}))

const image = (id: string, assetId?: string) =>
  ({
    id,
    url: `https://example.com/${id}.png`,
    asset: assetId ? { id: assetId } : undefined,
  }) as unknown as HttpTypes.AdminProductImage

const assetResponse = (
  id: string,
  {
    reference_counts = {},
    provider_id = "s3",
  }: Partial<HttpTypes.AdminAsset> = {}
) => ({
  asset: { id, file_id: `${id}.png`, provider_id, reference_counts },
  active_provider_id: "s3",
})

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
)

const renderPrompt = () =>
  renderHook(() => useDeleteUnusedAssetsPrompt(), { wrapper }).result.current

describe("useDeleteUnusedAssetsPrompt", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.deniedPermissions = []
    mocks.prompt.mockResolvedValue(true)
    mocks.retrieve.mockImplementation(async (id: string) => assetResponse(id))
    mocks.deleteFile.mockResolvedValue({ deleted: true })
  })

  it("deletes each unused asset once after a single confirmation", async () => {
    await renderPrompt()([
      image("img_1", "asset_1"),
      image("img_2", "asset_1"),
      image("img_3", "asset_2"),
    ])

    expect(mocks.retrieve.mock.calls).toEqual([["asset_1"], ["asset_2"]])
    expect(mocks.prompt).toHaveBeenCalledTimes(1)
    expect(mocks.prompt.mock.calls[0][0].description).toBe(
      "products.media.deleteUnusedFiles.description:2"
    )
    expect(mocks.deleteFile.mock.calls).toEqual([
      ["asset_1.png"],
      ["asset_2.png"],
    ])
    expect(mocks.toast.success).toHaveBeenCalledWith(
      "products.media.deleteUnusedFiles.successToast:2"
    )
  })

  it("still prompts and deletes after the component unmounts", async () => {
    const { result, unmount } = renderHook(
      () => useDeleteUnusedAssetsPrompt(),
      { wrapper }
    )

    const done = result.current([image("img_1", "asset_1")])
    unmount()
    await done

    expect(mocks.prompt).toHaveBeenCalledTimes(1)
    expect(mocks.deleteFile.mock.calls).toEqual([["asset_1.png"]])
    expect(mocks.toast.success).toHaveBeenCalledTimes(1)
  })

  it("keeps the files when the prompt is canceled", async () => {
    mocks.prompt.mockResolvedValue(false)

    await renderPrompt()([image("img_1", "asset_1")])

    expect(mocks.prompt).toHaveBeenCalledTimes(1)
    expect(mocks.deleteFile).not.toHaveBeenCalled()
  })

  it("only counts the assets that can be deleted", async () => {
    const overrides: Record<string, Partial<HttpTypes.AdminAsset>> = {
      asset_used: { reference_counts: { brand: 1 } },
      asset_old_provider: { provider_id: "local" },
    }
    mocks.retrieve.mockImplementation(async (id: string) =>
      assetResponse(id, overrides[id])
    )

    await renderPrompt()([
      image("img_1", "asset_used"),
      image("img_2", "asset_old_provider"),
      image("img_3"),
      image("img_4", "asset_unused"),
    ])

    expect(mocks.prompt.mock.calls[0][0].description).toBe(
      "products.media.deleteUnusedFiles.description:1"
    )
    expect(mocks.deleteFile.mock.calls).toEqual([["asset_unused.png"]])
  })

  it("doesn't prompt when the asset is still used", async () => {
    mocks.retrieve.mockResolvedValue(
      assetResponse("asset_1", { reference_counts: { product_image: 1 } })
    )

    await renderPrompt()([image("img_1", "asset_1")])

    expect(mocks.prompt).not.toHaveBeenCalled()
  })

  it("doesn't prompt when the asset is stored by another provider", async () => {
    mocks.retrieve.mockResolvedValue(
      assetResponse("asset_1", { provider_id: "local" })
    )

    await renderPrompt()([image("img_1", "asset_1")])

    expect(mocks.prompt).not.toHaveBeenCalled()
  })

  it("doesn't send requests or prompt for images without an asset", async () => {
    await renderPrompt()([image("img_1")])

    expect(mocks.retrieve).not.toHaveBeenCalled()
    expect(mocks.prompt).not.toHaveBeenCalled()
  })

  it.each(["file:read", "file:delete"])(
    "doesn't send requests or prompt when the user doesn't have %s",
    async (permission) => {
      mocks.deniedPermissions = [permission]

      await renderPrompt()([image("img_1", "asset_1")])

      expect(mocks.retrieve).not.toHaveBeenCalled()
      expect(mocks.prompt).not.toHaveBeenCalled()
    }
  )

  it("doesn't prompt when checking the assets fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockReturnValue(undefined)
    mocks.retrieve.mockRejectedValue(new Error("Network error"))

    await renderPrompt()([image("img_1", "asset_1")])

    expect(mocks.prompt).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalled()
  })

  it("continues with the other assets when deleting one fails", async () => {
    mocks.deleteFile.mockRejectedValueOnce(new Error("Still in use"))

    await renderPrompt()([image("img_1", "asset_1"), image("img_2", "asset_2")])

    expect(mocks.toast.error).toHaveBeenCalledWith("Still in use")
    expect(mocks.deleteFile).toHaveBeenCalledTimes(2)
    expect(mocks.toast.success).toHaveBeenCalledWith(
      "products.media.deleteUnusedFiles.successToast:1"
    )
  })

  it("asks separately about removals that overlap", async () => {
    let answerFirst: (value: boolean) => void = () => {}
    mocks.prompt
      .mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          answerFirst = resolve
        })
      )
      .mockResolvedValueOnce(false)
    const promptToDelete = renderPrompt()

    const first = promptToDelete([image("img_1", "asset_1")])
    const second = promptToDelete([image("img_2", "asset_2")])
    await vi.waitFor(() => expect(mocks.prompt).toHaveBeenCalledTimes(1))
    answerFirst(true)
    await Promise.all([first, second])

    expect(mocks.prompt).toHaveBeenCalledTimes(2)
    expect(mocks.deleteFile.mock.calls).toEqual([["asset_1.png"]])
  })
})
