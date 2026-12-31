import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  Card: ({
    title,
    href,
    image,
  }: {
    title: string
    href: string
    image: string
  }) => (
    <a href={href} data-image={image}>
      {title}
    </a>
  ),
}))
vi.mock("@/utils/base-path-url", () => ({
  basePathUrl: (path: string) => `/ui${path}`,
}))

import { FigmaCard } from ".."

describe("rendering", () => {
  test("renders a card linking to the Figma file", () => {
    const { getByRole } = render(<FigmaCard />)
    const card = getByRole("link", { name: "Medusa UI" })
    expect(card).toHaveAttribute(
      "href",
      "https://www.figma.com/community/file/1278648465968635936/Medusa-UI"
    )
    expect(card).toHaveAttribute("data-image", "/ui/images/figma.png")
  })
})
