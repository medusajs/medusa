import { HttpTypes } from "@medusajs/types"
import { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ProductCreateForm } from "./product-create-form"

const mocks = vi.hoisted(() => ({
  uploadCreate: vi.fn(),
  mutateAsync: vi.fn(),
  setError: vi.fn(),
  setTab: vi.fn(),
  isSubmitting: false,
}))

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => [initial, mocks.setTab],
  useMemo: (fn: () => unknown) => fn(),
  useEffect: vi.fn(),
}))

vi.mock("react-hook-form", () => ({
  useWatch: () => [],
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => ({
  Button: vi.fn(),
  ProgressTabs: Object.assign(vi.fn(), {
    List: vi.fn(),
    Trigger: vi.fn(),
    Content: vi.fn(),
  }),
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock("../../../../../components/modals", () => ({
  RouteFocusModal: {
    Form: vi.fn(),
    Header: vi.fn(),
    Body: vi.fn(),
    Footer: vi.fn(),
    Close: vi.fn(),
  },
  useRouteModal: () => ({ handleSuccess: vi.fn() }),
}))

vi.mock("../../../../../components/utilities/keybound-form", () => ({
  KeyboundForm: vi.fn(),
}))

vi.mock("../../../../../dashboard-app/forms/hooks", () => ({
  useExtendableForm: () => ({
    control: {},
    handleSubmit: (fn: unknown) => fn,
    setError: mocks.setError,
    trigger: vi.fn(),
    formState: { isSubmitting: mocks.isSubmitting },
  }),
}))

vi.mock("../../../../../hooks/api/products", () => ({
  useCreateProduct: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
}))

vi.mock("../../../../../lib/client", () => ({
  sdk: {
    admin: {
      upload: { create: mocks.uploadCreate },
    },
  },
}))

vi.mock("../../../../../providers/extension-provider", () => ({
  useExtension: () => ({ getFormConfigs: () => [] }),
}))

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

vi.mock("../../constants", () => ({
  PRODUCT_CREATE_FORM_DEFAULTS: {},
  ProductCreateSchema: {},
}))

vi.mock("../product-create-details-form", () => ({
  ProductCreateDetailsForm: vi.fn(),
}))

vi.mock("../product-create-inventory-kit-form", () => ({
  ProductCreateInventoryKitForm: vi.fn(),
}))

vi.mock("../product-create-organize-form", () => ({
  ProductCreateOrganizeForm: vi.fn(),
}))

vi.mock("../product-create-variants-form", () => ({
  ProductCreateVariantsForm: vi.fn(),
}))

const props = {
  regions: [],
  store: {} as HttpTypes.AdminStore,
  pricePreferences: [],
}

const values = {
  title: "Shirt",
  categories: [],
  options: [],
  variants: [],
  media: [
    {
      id: "media_1",
      url: "blob:media-1",
      isThumbnail: true,
      file: new Blob(["image"], { type: "image/heic" }),
    },
  ],
}

const thumbnail = values.media[0]
const otherMedia = ["media_2", "media_3"].map((id) => ({
  ...thumbnail,
  id,
  url: `blob:${id}`,
  isThumbnail: false,
  file: new Blob([id], { type: "image/png" }),
}))

const pickedMedia = ["asset_1", "asset_2"].map((id) => ({
  id,
  url: `https://example.com/${id}.png`,
  isThumbnail: false,
  file: null,
}))

const submit = async (
  media: (Omit<typeof thumbnail, "file"> & {
    file: Blob | null
  })[] = values.media
) => {
  const element = ProductCreateForm(props) as ReactElement<{
    children: ReactElement<{
      onSubmit: (v: object) => Promise<void>
    }>
  }>

  await element.props.children.props.onSubmit({ ...values, media })
}

const findLoadingElements = (node: unknown): ReactElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap(findLoadingElements)
  }

  if (!node || typeof node !== "object" || !("props" in node)) {
    return []
  }

  const element = node as ReactElement<{
    isLoading?: boolean
    children?: unknown
  }>

  const found = "isLoading" in element.props ? [element] : []

  return [...found, ...findLoadingElements(element.props.children)]
}

describe("ProductCreateForm", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal("SubmitEvent", class {})
    mocks.isSubmitting = false
  })

  it("should show the save as draft and publish buttons as loading while the media is uploading", () => {
    mocks.isSubmitting = true

    const buttons = findLoadingElements(ProductCreateForm(props)) as ReactElement<{
      isLoading?: boolean
    }>[]

    expect(buttons).toHaveLength(2)
    buttons.forEach((button) => {
      expect(button.props.isLoading).toBe(true)
    })
  })

  it("should not create the product and should show the server's error when the upload fails", async () => {
    mocks.uploadCreate.mockRejectedValue(
      new Error("HEIC files are not allowed.")
    )

    await submit()

    expect(mocks.uploadCreate).toHaveBeenCalledTimes(1)
    expect(mocks.setError).toHaveBeenCalledWith("media", {
      type: "invalid_file",
      message: "HEIC files are not allowed.",
    })
    expect(mocks.setTab).toHaveBeenCalledWith("details")
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
  })

  it("should create the product with the uploaded media when the upload succeeds", async () => {
    mocks.uploadCreate.mockResolvedValue({
      files: [{ id: "file_1", url: "https://example.com/uploaded.png" }],
    })

    await submit()

    expect(mocks.setError).not.toHaveBeenCalled()
    expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.mutateAsync.mock.calls[0][0]).toMatchObject({
      thumbnail: "https://example.com/uploaded.png",
      images: [],
    })
  })

  it("should upload all files in one request and keep the thumbnail out of the images", async () => {
    mocks.uploadCreate.mockResolvedValue({
      files: ["first", "thumbnail", "second"].map((name) => ({
        id: `${name}.png`,
        url: `https://example.com/${name}.png`,
      })),
    })

    await submit([otherMedia[0], thumbnail, otherMedia[1]])

    expect(mocks.uploadCreate).toHaveBeenCalledTimes(1)
    expect(mocks.uploadCreate).toHaveBeenCalledWith({
      files: [otherMedia[0].file, thumbnail.file, otherMedia[1].file],
    })
    expect(mocks.mutateAsync.mock.calls[0][0]).toMatchObject({
      thumbnail: "https://example.com/thumbnail.png",
      images: [
        { url: "https://example.com/first.png" },
        { url: "https://example.com/second.png" },
      ],
    })
  })

  it("should send picked files by their URL without uploading them", async () => {
    await submit([pickedMedia[0], { ...pickedMedia[1], isThumbnail: true }])

    expect(mocks.uploadCreate).not.toHaveBeenCalled()
    // The thumbnail stays an image, so that its file is linked to the product.
    expect(mocks.mutateAsync.mock.calls[0][0]).toMatchObject({
      thumbnail: "https://example.com/asset_2.png",
      images: [
        { url: "https://example.com/asset_1.png" },
        { url: "https://example.com/asset_2.png" },
      ],
    })
  })

  it("should keep the order of picked and uploaded files", async () => {
    mocks.uploadCreate.mockResolvedValue({
      files: [{ id: "new.png", url: "https://example.com/new.png" }],
    })

    await submit([pickedMedia[0], otherMedia[0], pickedMedia[1]])

    expect(mocks.uploadCreate).toHaveBeenCalledWith({
      files: [otherMedia[0].file],
    })
    expect(mocks.mutateAsync.mock.calls[0][0].images).toEqual([
      { url: "https://example.com/asset_1.png" },
      { url: "https://example.com/new.png" },
      { url: "https://example.com/asset_2.png" },
    ])
  })
})
