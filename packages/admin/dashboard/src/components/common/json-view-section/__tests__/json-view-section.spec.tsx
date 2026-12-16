// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { JsonViewSection } from "../json-view-section"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.title ? `${key}(${options.title})` : key,
  }),
  Trans: () => null,
}))

vi.mock("@uiw/react-json-view", () => ({
  default: () => null,
}))

describe("JsonViewSection", () => {
  afterEach(() => {
    cleanup()
  })

  it("should name the expand button after the section title", () => {
    render(
      <>
        <JsonViewSection data={{ a: 1 }} title="Before" />
        <JsonViewSection data={{ a: 1 }} title="After" />
      </>
    )

    expect(
      screen.getByRole("button", { name: "json.expand(Before)" })
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "json.expand(After)" })
    ).toBeTruthy()
  })

  it("should fall back to the default header in the expand button name", () => {
    render(<JsonViewSection data={{ a: 1 }} />)

    expect(
      screen.getByRole("button", { name: "json.expand(json.header)" })
    ).toBeTruthy()
  })
})
