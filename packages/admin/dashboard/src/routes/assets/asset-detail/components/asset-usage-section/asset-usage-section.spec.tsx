// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { toast } from "@medusajs/ui"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ActionGroup } from "../../../../../components/common/action-menu"
import { AssetUsageSection } from "./asset-usage-section"

const mocks = vi.hoisted(() => ({
  data: {} as { references?: unknown[]; count?: number },
  canUpdateAssets: true,
  prompt: vi.fn(),
  deleteReference: vi.fn(),
}))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@medusajs/ui")>()),
  usePrompt: () => mocks.prompt,
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock("../../../../../components/common/action-menu", () => ({
  ActionMenu: ({ groups }: { groups: ActionGroup[] }) => (
    <>
      {groups
        .flatMap(({ actions }) => actions)
        .map(({ label, onClick }) => (
          <button key={label} onClick={onClick}>
            {label}
          </button>
        ))}
    </>
  ),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  useResourcePermissions: (resource: string) => ({
    canUpdate: resource === "file" && mocks.canUpdateAssets,
  }),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => {
      return options?.count !== undefined ? `${key}:${options.count}` : key
    },
  }),
}))

vi.mock("../../../../../hooks/api/assets", () => ({
  useAssetReferences: () => ({ ...mocks.data, isError: false }),
  useDeleteAssetReference: (assetId: string) => ({
    mutateAsync: (id: string) => mocks.deleteReference(assetId, id),
  }),
}))

const reference = (reference: string, reference_id: string) => ({
  id: `assetref_${reference_id}`,
  asset_id: "asset_1",
  reference,
  reference_id,
})

const imageReference = (imageId: string, productId: string) => ({
  ...reference("product_image", imageId),
  product_image: {
    id: imageId,
    product: { id: productId, title: `Title of ${productId}`, thumbnail: null },
  },
})

const renderSection = (references?: unknown[], count = references?.length) => {
  mocks.data = { references, count }

  render(
    <AssetUsageSection asset={{ id: "asset_1" } as HttpTypes.AdminAsset} />,
    { wrapper: MemoryRouter }
  )
}

describe("AssetUsageSection", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    mocks.canUpdateAssets = true
  })

  it("links each product once", () => {
    renderSection([
      imageReference("img_1", "prod_1"),
      imageReference("img_2", "prod_1"),
      imageReference("img_3", "prod_2"),
    ])

    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual(["/products/prod_1", "/products/prod_2"])
    expect(screen.getByText("Title of prod_1")).toBeTruthy()
    expect(screen.queryByText("product image")).toBeNull()
    expect(screen.queryByText(/assets\.usedBy\.more/)).toBeNull()
  })

  it("unlinks a product by deleting each of its references", async () => {
    mocks.prompt.mockResolvedValue(true)
    renderSection([
      imageReference("img_1", "prod_1"),
      imageReference("img_2", "prod_1"),
      imageReference("img_9", "prod_2"),
      reference("brand_logo", "brand_1"),
    ])

    fireEvent.click(screen.getAllByText("assets.usedBy.unlink.action")[0])

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(mocks.prompt).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "assets.usedBy.unlink.productWarning",
      })
    )
    expect(mocks.deleteReference.mock.calls).toEqual([
      ["asset_1", "assetref_img_1"],
      ["asset_1", "assetref_img_2"],
    ])
  })

  it("unlinks a record of another model by deleting its reference", async () => {
    mocks.prompt.mockResolvedValue(true)
    renderSection([
      imageReference("img_1", "prod_1"),
      reference("brand_logo", "brand_1"),
      reference("brand_logo", "brand_2"),
    ])

    fireEvent.click(screen.getAllByText("assets.usedBy.unlink.action")[1])

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(mocks.prompt).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "assets.usedBy.unlink.referenceWarning",
      })
    )
    expect(mocks.deleteReference.mock.calls).toEqual([
      ["asset_1", "assetref_brand_1"],
    ])
  })

  it("deletes nothing when unlinking isn't confirmed", async () => {
    mocks.prompt.mockResolvedValue(false)
    renderSection([
      imageReference("img_1", "prod_1"),
      reference("brand_logo", "brand_1"),
    ])

    screen
      .getAllByText("assets.usedBy.unlink.action")
      .forEach((action) => fireEvent.click(action))

    await waitFor(() => expect(mocks.prompt).toHaveBeenCalledTimes(2))
    expect(mocks.deleteReference).not.toHaveBeenCalled()
  })

  it("offers unlinking only to users who can update assets", () => {
    mocks.canUpdateAssets = false
    renderSection([
      imageReference("img_1", "prod_1"),
      reference("brand_logo", "brand_1"),
    ])

    expect(screen.queryByText("assets.usedBy.unlink.action")).toBeNull()
  })

  it("lists references of other models", () => {
    renderSection([
      imageReference("img_1", "prod_1"),
      reference("brand_logo", "brand_1"),
    ])

    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(screen.getByText("brand logo")).toBeTruthy()
    expect(screen.getByText("brand_1")).toBeTruthy()
    expect(screen.queryByText("img_1")).toBeNull()
  })

  it("lists product images whose product can't be read", () => {
    renderSection([
      {
        ...reference("product_image", "img_1"),
        product_image: { id: "img_1" },
      },
      reference("product_image", "img_2"),
    ])

    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.getAllByText("product image")).toHaveLength(2)
    expect(screen.getByText("img_1")).toBeTruthy()
    expect(screen.getByText("img_2")).toBeTruthy()
    expect(screen.queryByText("assets.usedBy.empty")).toBeNull()
  })

  it("shows how many references aren't loaded", () => {
    renderSection(
      [imageReference("img_1", "prod_1"), imageReference("img_2", "prod_1")],
      7
    )

    expect(screen.getByText("assets.usedBy.more:5")).toBeTruthy()
  })

  it("shows the empty state only once the references are loaded", () => {
    renderSection(undefined)
    expect(screen.queryByText("assets.usedBy.empty")).toBeNull()
    cleanup()

    renderSection([])
    expect(screen.getByText("assets.usedBy.empty")).toBeTruthy()
  })
})
