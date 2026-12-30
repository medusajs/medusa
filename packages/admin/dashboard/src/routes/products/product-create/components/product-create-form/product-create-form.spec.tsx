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

vi.mock("../../utils", () => ({
  normalizeProductFormValues: (values: unknown) => values,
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
  media: [
    {
      id: "media_1",
      url: "blob:media-1",
      isThumbnail: true,
      file: new Blob(["image"], { type: "image/heic" }),
    },
  ],
}

const submit = async () => {
  const element = ProductCreateForm(props) as ReactElement<{
    children: ReactElement<{
      onSubmit: (v: typeof values) => Promise<void>
    }>
  }>

  await element.props.children.props.onSubmit(values)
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
    expect(mocks.mutateAsync.mock.calls[0][0].media).toEqual([
      {
        id: "file_1",
        url: "https://example.com/uploaded.png",
        isThumbnail: true,
      },
    ])
  })
})
