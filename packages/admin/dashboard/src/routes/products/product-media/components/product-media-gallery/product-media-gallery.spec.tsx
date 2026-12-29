// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { PropsWithChildren } from "react"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"

import { ProductMediaGallery } from "./product-media-gallery"

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  promptToDeleteUnusedAssets: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@medusajs/ui")>()),
  Tooltip: ({ children }: PropsWithChildren) => children,
  usePrompt: () => async () => true,
}))

vi.mock("../../../../../components/modals", () => ({
  RouteFocusModal: {
    Header: ({ children }: PropsWithChildren) => children,
    Body: ({ children }: PropsWithChildren) => children,
  },
}))

vi.mock("../../../../../hooks/api/products", () => ({
  useUpdateProduct: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
}))

vi.mock("../../hooks/use-delete-unused-assets-prompt", () => ({
  useDeleteUnusedAssetsPrompt: () => mocks.promptToDeleteUnusedAssets,
}))

const product = {
  id: "prod_1",
  thumbnail: null,
  images: [
    {
      id: "img_1",
      url: "https://example.com/1.png",
      assets: [{ id: "asset_1" }],
    },
    {
      id: "img_2",
      url: "https://example.com/2.png",
      assets: [{ id: "asset_2" }],
    },
  ],
} as unknown as HttpTypes.AdminProduct

it("offers to delete the file of the image it removes", async () => {
  render(<ProductMediaGallery product={product} />, { wrapper: MemoryRouter })

  fireEvent.click(screen.getByText("products.media.deleteImageLabel"))

  await waitFor(() =>
    expect(mocks.promptToDeleteUnusedAssets).toHaveBeenCalledWith([
      product.images![0],
    ])
  )
  expect(mocks.mutateAsync).toHaveBeenCalledWith({
    images: [{ id: "img_2", url: "https://example.com/2.png" }],
    thumbnail: undefined,
  })
})
