// @vitest-environment jsdom
import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { VariantPricesSection } from "./variant-prices-section"

const mocks = vi.hoisted(() => ({
  regions: undefined as { id: string; name: string }[] | undefined,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}))

vi.mock("react-router-dom", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))

vi.mock("../../../../../providers/permissions-provider", () => ({
  usePermissions: () => ({ hasAllPermissions: () => false }),
}))

vi.mock("../../../../../hooks/api/regions", () => ({
  useRegions: () => ({ regions: mocks.regions }),
}))

const price = (
  id: string,
  currency_code: string,
  amount: number,
  rules: Record<string, unknown> = {}
) => ({ id, currency_code, amount, rules })

const renderSection = (prices: ReturnType<typeof price>[]) => {
  const variant = {
    id: "variant_1",
    product_id: "prod_1",
    prices,
  } as any

  render(<VariantPricesSection variant={variant} />)
}

const rowTexts = () =>
  screen
    .queryAllByText(/^[A-Z]{3}$/)
    .map((el) => el.closest("div")?.textContent?.replace(/\s+/g, " ").trim())

describe("VariantPricesSection", () => {
  beforeEach(() => {
    mocks.regions = [
      { id: "reg_1", name: "Germany" },
      { id: "reg_2", name: "France" },
    ]
  })

  afterEach(() => {
    cleanup()
  })

  it("should list region prices next to the currency price, labeled with their region", () => {
    renderSection([
      price("price_1", "usd", 10),
      price("price_2", "eur", 20, { region_id: "reg_1" }),
      price("price_3", "eur", 30, { region_id: "reg_2" }),
    ])

    const rows = rowTexts()
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain("USD")
    expect(rows.find((r) => r?.includes("Germany"))).toContain("EUR")
    expect(rows.find((r) => r?.includes("France"))).toContain("EUR")
    expect(
      screen.getByText(/products\.variant\.pricesPagination/).textContent
    ).toContain('"total":3')
  })

  it("should reveal region prices with show more", () => {
    renderSection([
      price("price_1", "usd", 10),
      price("price_2", "eur", 20),
      price("price_3", "dkk", 30),
      price("price_4", "eur", 40, { region_id: "reg_1" }),
    ])

    expect(rowTexts()).toHaveLength(3)

    fireEvent.click(screen.getByText("actions.showMore"))

    const rows = rowTexts()
    expect(rows).toHaveLength(4)
    expect(rows.find((r) => r?.includes("Germany"))).toContain("EUR")
  })

  it("should show region prices when every price has a region rule", () => {
    renderSection([price("price_1", "eur", 20, { region_id: "reg_1" })])

    expect(rowTexts()).toHaveLength(1)
    expect(screen.queryByText("general.noRecordsTitle")).toBeNull()
  })

  it("should fall back to the region id when the region can't be loaded", () => {
    mocks.regions = undefined

    renderSection([price("price_1", "eur", 20, { region_id: "reg_1" })])

    expect(rowTexts()[0]).toContain("reg_1")
  })
})
