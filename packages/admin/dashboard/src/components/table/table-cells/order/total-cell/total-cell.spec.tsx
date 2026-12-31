import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { TotalCell } from "./total-cell"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

describe("TotalCell", () => {
  it("renders a zero total instead of the placeholder", () => {
    const html = renderToStaticMarkup(
      <TotalCell currencyCode="usd" total={0} />
    )

    expect(html).not.toContain(">-<")
    expect(html).toContain("0.00 USD")
  })

  it("renders the placeholder for a missing total", () => {
    const html = renderToStaticMarkup(
      <TotalCell currencyCode="usd" total={null} />
    )

    expect(html).toContain(">-<")
  })
})
