import { HttpTypes } from "@medusajs/types"
import { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { EditProductMediaForm } from "./edit-product-media-form"

const mocks = vi.hoisted(() => ({
  uploadCreate: vi.fn(),
  promptToDeleteUnusedAssets: vi.fn(),
  mutateAsync: vi.fn(),
  setError: vi.fn(),
  isSubmitting: false,
}))

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (fn: unknown) => fn,
}))

vi.mock("react-hook-form", () => ({
  useForm: () => ({
    control: {},
    handleSubmit: (fn: unknown) => fn,
    setError: mocks.setError,
    formState: { isSubmitting: mocks.isSubmitting },
  }),
  useFieldArray: () => ({
    fields: [],
    append: vi.fn(),
    remove: vi.fn(),
    update: vi.fn(),
  }),
}))

vi.mock("@dnd-kit/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dnd-kit/core")>()),
  useSensor: vi.fn(),
  useSensors: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => ({
  Button: vi.fn(),
  Checkbox: vi.fn(),
  clx: vi.fn(),
  CommandBar: Object.assign(vi.fn(), {
    Bar: vi.fn(),
    Value: vi.fn(),
    Seperator: vi.fn(),
    Command: vi.fn(),
  }),
  Tooltip: vi.fn(),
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

vi.mock("../../../../../hooks/api/products", () => ({
  useUpdateProduct: () => ({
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

vi.mock("../../hooks/use-delete-unused-assets-prompt", () => ({
  useDeleteUnusedAssetsPrompt: () => mocks.promptToDeleteUnusedAssets,
}))

vi.mock("../../../common/components/asset-picker", () => ({
  AssetPicker: vi.fn(),
}))

vi.mock("../../../common/components/upload-media-form-item", () => ({
  UploadMediaFormItem: vi.fn(),
}))

const product = {
  id: "prod_1",
  thumbnail: "https://example.com/existing.png",
  images: [{ id: "img_1", url: "https://example.com/existing.png" }],
} as unknown as HttpTypes.AdminProduct

const media = [
  {
    id: "img_1",
    url: "https://example.com/existing.png",
    isThumbnail: true,
    file: null,
  },
  {
    id: "new_media",
    url: "blob:new-media",
    isThumbnail: false,
    file: new Blob(["<svg />"], { type: "image/svg+xml" }),
  },
]

const pickedMedia = {
  id: "asset_picked",
  url: "https://example.com/picked.png",
  isThumbnail: false,
  file: null,
}

const submit = async (
  values: (Omit<(typeof media)[number], "file"> & {
    file: Blob | null
  })[] = media
) => {
  const element = EditProductMediaForm({ product }) as ReactElement<{
    children: ReactElement<{
      onSubmit: (values: { media: typeof media }) => Promise<void>
    }>
  }>

  await element.props.children.props.onSubmit({ media: values })
}

const findSubmitButton = (node: unknown): ReactElement | undefined => {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findSubmitButton(child)
      if (found) {
        return found
      }
    }
    return undefined
  }

  if (!node || typeof node !== "object" || !("props" in node)) {
    return undefined
  }

  const element = node as ReactElement<{
    type?: string
    children?: unknown
  }>

  if (element.props.type === "submit") {
    return element
  }

  return findSubmitButton(element.props.children)
}

describe("EditProductMediaForm", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isSubmitting = false
  })

  it("should show the save button as loading while the media is uploading", () => {
    mocks.isSubmitting = true

    const button = findSubmitButton(EditProductMediaForm({ product })) as
      | ReactElement<{ isLoading?: boolean }>
      | undefined

    expect(button).toBeDefined()
    expect(button!.props.isLoading).toBe(true)
  })

  it("should not update the product and should show the server's error when the upload fails", async () => {
    mocks.uploadCreate.mockRejectedValue(new Error("SVG files are not allowed."))

    await submit()

    expect(mocks.uploadCreate).toHaveBeenCalledTimes(1)
    expect(mocks.setError).toHaveBeenCalledWith("media", {
      type: "invalid_file",
      message: "SVG files are not allowed.",
    })
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
  })

  it("should upload new files and keep the ids of existing images", async () => {
    mocks.uploadCreate.mockResolvedValue({
      files: [{ id: "file_1", url: "https://example.com/uploaded.png" }],
    })

    await submit()

    expect(mocks.setError).not.toHaveBeenCalled()
    expect(mocks.uploadCreate).toHaveBeenCalledWith({ files: [media[1].file] })
    expect(mocks.mutateAsync).toHaveBeenCalledTimes(1)
    expect(mocks.mutateAsync.mock.calls[0][0]).toEqual({
      images: [
        { id: "img_1", url: "https://example.com/existing.png" },
        { url: "https://example.com/uploaded.png" },
      ],
      thumbnail: "https://example.com/existing.png",
    })
  })

  it("should map uploaded files to their entries and use the file's url as the thumbnail", async () => {
    mocks.uploadCreate.mockResolvedValue({
      files: [
        { id: "file_1", url: "https://example.com/first.png" },
        { id: "file_2", url: "https://example.com/second.png" },
      ],
    })

    await submit([
      { ...media[1], id: "new_1" },
      { ...media[0], isThumbnail: false },
      { ...media[1], id: "new_2", isThumbnail: true },
    ])

    expect(mocks.mutateAsync.mock.calls[0][0]).toEqual({
      images: [
        { url: "https://example.com/first.png" },
        { id: "img_1", url: "https://example.com/existing.png" },
        { url: "https://example.com/second.png" },
      ],
      thumbnail: "https://example.com/second.png",
    })
  })

  it("should send picked files by their URL without uploading them", async () => {
    await submit([
      { ...media[0], isThumbnail: false },
      { ...pickedMedia, isThumbnail: true },
    ])

    expect(mocks.uploadCreate).not.toHaveBeenCalled()
    expect(mocks.mutateAsync.mock.calls[0][0]).toEqual({
      images: [
        { id: "img_1", url: "https://example.com/existing.png" },
        { url: "https://example.com/picked.png" },
      ],
      thumbnail: "https://example.com/picked.png",
    })
  })

  it("should not send the generated ID of a thumbnail that isn't one of the images", async () => {
    await submit([{ ...media[0], id: "generated" }])

    expect(mocks.mutateAsync.mock.calls[0][0].images).toEqual([
      { url: "https://example.com/existing.png" },
    ])
  })

  it("should offer to delete the files of the removed images after the update", async () => {
    await submit([])

    expect(mocks.promptToDeleteUnusedAssets).toHaveBeenCalledWith(
      product.images
    )
    expect(mocks.mutateAsync.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.promptToDeleteUnusedAssets.mock.invocationCallOrder[0]
    )
  })

  it("should not offer to delete files when the update fails", async () => {
    mocks.mutateAsync.mockRejectedValueOnce(new Error("Update failed"))

    await expect(submit([])).rejects.toThrow("Update failed")

    expect(mocks.promptToDeleteUnusedAssets).not.toHaveBeenCalled()
  })
})
