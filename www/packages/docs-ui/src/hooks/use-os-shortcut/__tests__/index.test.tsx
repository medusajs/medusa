import React from "react"
import { act, render } from "@testing-library/react"
import { hydrateRoot } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockGetOsShortcut = vi.fn(() => "Ctrl")

vi.mock("@/utils/os-browser-utils", () => ({
  getOsShortcut: () => mockGetOsShortcut(),
}))

import { useOsShortcut } from "../index"

const Shortcut = () => <kbd>{useOsShortcut()}</kbd>

afterEach(() => {
  vi.restoreAllMocks()
})

describe("useOsShortcut", () => {
  test("returns the shortcut of the user's OS in the browser", () => {
    const { container } = render(<Shortcut />)
    expect(container).toHaveTextContent("Ctrl")
  })

  test("switches from the server's shortcut without a hydration mismatch", async () => {
    const onRecoverableError = vi.fn()
    const container = document.createElement("div")
    container.innerHTML = renderToString(<Shortcut />)
    expect(container).toHaveTextContent("⌘")

    const root = await act(async () =>
      hydrateRoot(container, <Shortcut />, { onRecoverableError })
    )
    expect(container).toHaveTextContent("Ctrl")
    expect(onRecoverableError).not.toHaveBeenCalled()
    await act(async () => root.unmount())
  })
})
