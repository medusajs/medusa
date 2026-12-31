// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { AssetCreateForm } from "./asset-create-form"

const mocks = vi.hoisted(() => ({ upload: vi.fn() }))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../../components/modals", () => {
  const Passthrough = ({ children }: { children?: ReactNode }) => (
    <>{children}</>
  )
  return {
    RouteFocusModal: {
      Form: Passthrough,
      Header: Passthrough,
      Body: Passthrough,
      Title: Passthrough,
      Description: Passthrough,
      Footer: Passthrough,
      Close: Passthrough,
    },
    useRouteModal: () => ({ handleSuccess: vi.fn() }),
  }
})

vi.mock("../../../../../components/utilities/keybound-form", () => ({
  KeyboundForm: (props: { onSubmit: () => void; children: ReactNode }) => (
    <form {...props} />
  ),
}))

vi.mock("../../../../../components/common/form", () => {
  const Passthrough = ({ children }: { children?: ReactNode }) => (
    <>{children}</>
  )
  return {
    Form: {
      Field: ({ render }: { render: () => ReactNode }) => render(),
      Item: Passthrough,
      Control: Passthrough,
      ErrorMessage: () => null,
    },
  }
})

vi.mock("../../../../../hooks/api/assets", () => ({
  useCreateAssets: () => ({ mutateAsync: mocks.upload, isPending: false }),
}))

const image = new File(["image"], "shirt.png", { type: "image/png" })
const guide = new File(["guide"], "guide.pdf", { type: "application/pdf" })

const selectFiles = (container: HTMLElement, files: File[]) =>
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files },
  })

describe("AssetCreateForm", () => {
  beforeEach(() => {
    // The checkbox measures itself, which jsdom doesn't support.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    URL.createObjectURL = vi.fn((file) => `blob:${(file as File).name}`)
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it("previews images and shows the name of other files", async () => {
    const { container } = render(<AssetCreateForm />)

    selectFiles(container, [image, guide])

    const preview = await screen.findByAltText("shirt.png")
    expect(preview.getAttribute("src")).toBe("blob:shirt.png")
    expect(screen.getByText("guide.pdf")).toBeTruthy()
  })

  it("uploads only the files that weren't removed", async () => {
    const { container } = render(<AssetCreateForm />)
    selectFiles(container, [image, guide])

    fireEvent.click(await screen.findByRole("checkbox", { name: "shirt.png" }))
    fireEvent.click(await screen.findByText("actions.remove"))
    await waitFor(() => expect(screen.queryByAltText("shirt.png")).toBeNull())
    fireEvent.click(screen.getByText("assets.create.action"))

    await waitFor(() =>
      expect(mocks.upload).toHaveBeenCalledWith(
        { files: [guide] },
        expect.anything()
      )
    )
  })
})
