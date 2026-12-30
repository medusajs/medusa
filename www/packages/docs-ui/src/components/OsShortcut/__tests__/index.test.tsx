import React from "react"
import { render } from "@testing-library/react"
import { describe, expect, test, vi } from "vitest"

vi.mock("@/utils/os-browser-utils", () => ({
  getOsShortcut: () => "Ctrl",
}))

import { OsShortcut } from "../index"

describe("rendering", () => {
  test("renders only the shortcut's text", () => {
    const { container } = render(
      <kbd>
        <OsShortcut />E
      </kbd>
    )
    expect(container.innerHTML).toBe("<kbd>CtrlE</kbd>")
  })
})
