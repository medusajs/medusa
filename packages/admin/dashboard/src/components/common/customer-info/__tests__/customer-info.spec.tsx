// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { TooltipProvider } from "@medusajs/ui"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CustomerInfo } from "../customer-info"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

const LONG_SHIPPING_NAME = "s".repeat(60)
const LONG_BILLING_NAME = "b".repeat(60)

const order = {
  shipping_address: {
    first_name: "Jane",
    last_name: LONG_SHIPPING_NAME,
    address_1: "1 Main Street",
    city: "Copenhagen",
    country_code: "dk",
  },
  billing_address: {
    first_name: "Jane",
    last_name: LONG_BILLING_NAME,
    address_1: "2 Main Street",
    city: "Copenhagen",
    country_code: "dk",
  },
} as unknown as HttpTypes.AdminOrder

describe("CustomerInfo.Addresses", () => {
  afterEach(() => {
    cleanup()
  })

  it("should let the address column shrink so long unbroken words wrap inside the card", () => {
    render(
      <TooltipProvider>
        <CustomerInfo.Addresses data={order} />
      </TooltipProvider>
    )

    for (const name of [LONG_SHIPPING_NAME, LONG_BILLING_NAME]) {
      const line = screen.getByText(new RegExp(name))
      const valueGrid = line.closest("p")?.parentElement

      expect(valueGrid?.className).toContain("grid-cols-[minmax(0,1fr)_20px]")
    }
  })
})
