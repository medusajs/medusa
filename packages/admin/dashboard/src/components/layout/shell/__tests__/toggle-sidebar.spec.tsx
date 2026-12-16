// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ToggleSidebar } from "../shell"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("../../../../providers/sidebar-provider", () => ({
  useSidebar: () => ({ toggle: vi.fn() }),
}))

describe("ToggleSidebar", () => {
  afterEach(() => {
    cleanup()
  })

  it("should give the desktop and mobile toggles an accessible name", () => {
    render(<ToggleSidebar />)

    expect(
      screen.getAllByRole("button", { name: "app.nav.toggleSidebar" })
    ).toHaveLength(2)
  })
})
