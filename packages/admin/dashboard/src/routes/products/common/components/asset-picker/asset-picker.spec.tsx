// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { FocusModal, TooltipProvider } from "@medusajs/ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { StackedModalProvider } from "../../../../../components/modals/stacked-modal-provider"
import { AssetPicker } from "./asset-picker"

const mocks = vi.hoisted(() => ({
  append: vi.fn(),
  useAssets: vi.fn(),
  canReadFiles: true,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../../hooks/api/assets", () => ({
  useAssets: mocks.useAssets,
}))

vi.mock("../../../../../providers/permissions-provider", () => ({
  useRegisterPermissions: () => undefined,
  usePermissions: () => ({
    isLoading: false,
    hasAnyPermission: (permissions: string[]) =>
      mocks.canReadFiles && permissions.includes("file:read"),
    hasAllPermissions: (permissions: string[]) =>
      mocks.canReadFiles && permissions.includes("file:read"),
  }),
}))

vi.mock("../../../product-create/constants", () => ({ MediaSchema: {} }))

const asset = (id: string) => ({
  id,
  url: `https://example.com/${id}.png`,
  filename: `${id}.png`,
  mime_type: "image/png",
  access: "public",
  alt_text: null,
})

const pages = [[asset("asset_1"), asset("asset_2")], [asset("asset_3")]]

const media = (id: string) => ({
  id,
  url: `https://example.com/${id}.png`,
  filename: `${id}.png`,
  isThumbnail: false,
  file: null,
})

const openPicker = (current: { url: string }[] = []) => {
  render(
    <TooltipProvider>
      <FocusModal open>
        <StackedModalProvider onOpenChange={vi.fn()}>
          <FocusModal.Content>
            <AssetPicker media={current} append={mocks.append} />
          </FocusModal.Content>
        </StackedModalProvider>
      </FocusModal>
    </TooltipProvider>
  )
  fireEvent.click(screen.getByText("assets.picker.action"))
}

const getCheckbox = (filename: string) =>
  screen
    .getByText(filename)
    .closest("tr")!
    .querySelector<HTMLButtonElement>("[role=checkbox]")!

const confirm = () => fireEvent.click(screen.getByText("actions.add"))

describe("AssetPicker", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    // Not implemented in jsdom.
    Element.prototype.scroll = vi.fn()
    mocks.canReadFiles = true
    mocks.append.mockReset()
    mocks.useAssets.mockReset()
    mocks.useAssets.mockImplementation(({ offset }: { offset: number }) => ({
      assets: pages[offset / 20],
      count: 21,
      isPending: false,
      isError: false,
    }))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("is hidden without file:read", () => {
    mocks.canReadFiles = false

    render(<AssetPicker media={[]} append={mocks.append} />)

    expect(screen.queryByText("assets.picker.action")).toBeNull()
  })

  it("only lists public images and searches them", async () => {
    openPicker()

    expect(mocks.useAssets.mock.lastCall![0]).toEqual({
      access: "public",
      mime_type: { $like: "image/%" },
      q: undefined,
      limit: 20,
      offset: 0,
      order: "-created_at",
    })

    fireEvent.change(screen.getByPlaceholderText("general.search"), {
      target: { value: "shirt" },
    })

    await waitFor(() =>
      expect(mocks.useAssets.mock.lastCall![0]).toMatchObject({ q: "shirt" })
    )
  })

  it("adds the assets selected on every page", () => {
    openPicker()

    fireEvent.click(getCheckbox("asset_1.png"))
    fireEvent.click(getCheckbox("asset_2.png"))
    fireEvent.click(getCheckbox("asset_2.png"))
    fireEvent.click(screen.getByText("general.next"))
    fireEvent.click(getCheckbox("asset_3.png"))
    confirm()

    expect(mocks.append).toHaveBeenCalledTimes(1)
    expect(mocks.append).toHaveBeenCalledWith([
      media("asset_1"),
      media("asset_3"),
    ])
    expect(screen.queryByText("assets.picker.header")).toBeNull()
  })

  it("doesn't add assets that are already in the form", () => {
    openPicker([
      { url: "https://example.com/asset_1.png" },
      { url: "blob:new-upload" },
    ])

    expect(getCheckbox("asset_1.png").disabled).toBe(true)
    expect(getCheckbox("asset_1.png").getAttribute("aria-checked")).toBe("true")

    // Selects all rows of the page.
    fireEvent.click(screen.getAllByRole("checkbox")[0])
    confirm()

    expect(mocks.append).toHaveBeenCalledWith([media("asset_2")])
  })
})
