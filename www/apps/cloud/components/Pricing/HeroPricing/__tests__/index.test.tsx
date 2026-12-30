import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  Button: ({
    variant,
    children,
  }: {
    variant: string
    children: React.ReactNode
  }) => <span data-variant={variant}>{children}</span>,
  H3: ({ id, children }: { id: string; children: React.ReactNode }) => (
    <h3 id={id}>{children}</h3>
  ),
}))
vi.mock("../../../../utils/sanity-client", () => ({
  sanityClient: {},
}))

import HeroPricing from ".."
import type { HeroPricingFields } from "../../../../utils/types"

type Option = HeroPricingFields["options"][number]

const createButton = (
  variant: string,
  link: Partial<Option["buttons"][number]["link"]> = {}
): Option["buttons"][number] => ({
  _key: variant,
  _type: "button",
  link: { _type: "link", label: `${variant} button`, type: "url", ...link },
  size: "base",
  variant,
})

const createOption = (option: Partial<Option> = {}): Option => ({
  _key: "pro",
  _type: "option",
  title: "Pro Plan",
  subtitle: "$299 / month",
  description: "For growing businesses",
  features: ["Autoscaling", "Previews"],
  buttons: [],
  ...option,
})

describe("rendering", () => {
  test("renders nothing when there are no options", () => {
    const { container } = render(
      <HeroPricing data={{} as unknown as HeroPricingFields} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  test("renders the option's details", () => {
    const { getByRole, getByText } = render(
      <HeroPricing
        data={{
          options: [createOption({ pre_features: "Everything in Hobby" })],
        }}
      />
    )
    const heading = getByRole("heading", { level: 3 })
    expect(heading).toHaveTextContent("Pro Plan")
    expect(heading).toHaveAttribute("id", "pro-plan")
    expect(getByText("$299 / month")).toBeInTheDocument()
    expect(getByText("For growing businesses")).toBeInTheDocument()
    expect(getByText("Everything in Hobby")).toBeInTheDocument()
    expect(getByText("Autoscaling")).toBeInTheDocument()
    expect(getByText("Previews")).toBeInTheDocument()
  })

  test("renders all options", () => {
    const { getAllByRole } = render(
      <HeroPricing
        data={{
          options: [
            createOption({ _key: "hobby", title: "Hobby" }),
            createOption({ _key: "pro", title: "Pro" }),
          ],
        }}
      />
    )
    expect(
      getAllByRole("heading").map((heading) => heading.textContent)
    ).toEqual(["Hobby", "Pro"])
  })
})

describe("buttons", () => {
  test.each([
    ["primary", "primary"],
    ["dark", "primary"],
    ["transparent", "transparent"],
    ["light", "secondary"],
  ])("maps the %s variant to %s", (variant, expected) => {
    const { getByText } = render(
      <HeroPricing
        data={{ options: [createOption({ buttons: [createButton(variant)] })] }}
      />
    )
    expect(getByText(`${variant} button`)).toHaveAttribute(
      "data-variant",
      expected
    )
  })

  test.each([
    [{ url: "https://cloud.medusajs.com" }, "https://cloud.medusajs.com"],
    [{ path: "https://example.com" }, "https://example.com"],
    [{ path: "/contact" }, "https://medusajs.com/contact"],
  ])("links the button %o to %s", (link, expected) => {
    const { getByRole } = render(
      <HeroPricing
        data={{
          options: [createOption({ buttons: [createButton("primary", link)] })],
        }}
      />
    )
    expect(getByRole("link").getAttribute("href")).toBe(expected)
    expect(getByRole("link")).toHaveAttribute("target", "_blank")
  })
})
