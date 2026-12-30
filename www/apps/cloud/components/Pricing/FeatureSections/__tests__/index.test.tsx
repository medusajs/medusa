import React from "react"
import { describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock components
vi.mock("docs-ui", () => ({
  BorderedIcon: () => <div data-testid="section-icon" />,
  H3: ({ id, children }: { id: string; children: React.ReactNode }) => (
    <h3 id={id}>{children}</h3>
  ),
  MarkdownContent: ({ children }: { children: string }) => (
    <span data-testid="cell">{children}</span>
  ),
  MDXComponents: {
    p: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  },
}))
vi.mock("../../../../config", () => ({
  config: { baseUrl: "https://docs.medusajs.com" },
}))
vi.mock("../../../../utils/sanity-client", () => ({
  sanityClient: {},
}))

import FeatureSections from ".."
import type { Block, FeatureTableFields } from "../../../../utils/types"

type FeatureSection = FeatureTableFields["featureSections"][number]

const createBlocks = (...lines: string[]): Block[] =>
  lines.map((text) => ({
    _key: text,
    _type: "block",
    children: [{ _key: text, _type: "span", marks: [], text }],
    markDefs: [],
    style: "normal",
  }))

const createSection = (
  subtitle: string,
  rows: FeatureSection["rows"] = []
): FeatureSection => ({
  _key: subtitle,
  header: {
    _type: "sectionHeader",
    icon: { _type: "image", asset: { _ref: "", _type: "reference" } },
    subtitle,
    title: `${subtitle} description`,
  },
  rows,
})

const row: FeatureSection["rows"][number] = {
  _key: "row",
  column1: createBlocks("Orders"),
  column2: createBlocks("Up to 10", "Per-month"),
  column3: createBlocks("Unlimited"),
  column4: createBlocks("Custom"),
}

describe("rendering", () => {
  test("renders nothing when there are no sections", () => {
    const { container } = render(
      <FeatureSections featureSections={[]} columnCount={2} columns={[]} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  test("renders the column headers", () => {
    const { getByText } = render(
      <FeatureSections
        featureSections={[createSection("Search")]}
        columnCount={2}
        columns={["Hobby", "Pro"]}
      />
    )
    expect(getByText("Features")).toBeInTheDocument()
    expect(getByText("Hobby")).toBeInTheDocument()
    expect(getByText("Pro")).toBeInTheDocument()
  })

  test("renders the section's header", () => {
    const { getByRole, getByText } = render(
      <FeatureSections
        featureSections={[createSection("Commerce features")]}
        columnCount={2}
        columns={["Hobby", "Pro"]}
      />
    )
    expect(getByRole("heading")).toHaveTextContent("Commerce features")
    expect(getByRole("heading")).toHaveAttribute("id", "commerce-features")
    expect(getByText("Commerce features description")).toBeInTheDocument()
  })

  test("renders an icon only for known sections", () => {
    const { getAllByTestId } = render(
      <FeatureSections
        featureSections={[createSection("Search"), createSection("Unknown")]}
        columnCount={2}
        columns={["Hobby", "Pro"]}
      />
    )
    expect(getAllByTestId("section-icon")).toHaveLength(1)
  })
})

describe("rows", () => {
  test("renders linked feature names, line breaks, and escaped dashes", () => {
    const { getAllByTestId } = render(
      <FeatureSections
        featureSections={[createSection("Search", [row])]}
        columnCount={3}
        columns={["Hobby", "Pro", "Enterprise"]}
      />
    )
    expect(getAllByTestId("cell").map((cell) => cell.textContent)).toEqual([
      "[Orders](https://docs.medusajs.com/resources/commerce\\-modules/order)",
      "Up to 10  \nPer\\-month",
      "Unlimited",
      "Custom",
    ])
  })

  test("renders only as many value columns as the column count", () => {
    const { getAllByTestId, queryByText } = render(
      <FeatureSections
        featureSections={[createSection("Search", [row])]}
        columnCount={2}
        columns={["Hobby", "Pro"]}
      />
    )
    expect(getAllByTestId("cell")).toHaveLength(3)
    expect(queryByText("Custom")).not.toBeInTheDocument()
  })
})
