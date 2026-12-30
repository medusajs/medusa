import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render } from "@testing-library/react"

// mock data
let isMobile = false

// mock functions
const mockScrollTo = vi.fn()
const mockGetScrolledTop = vi.fn(() => 100)
const mockScrollableElement = { scrollTo: mockScrollTo }

// mock components
vi.mock("docs-ui", () => ({
  CodeBlock: ({ source }: { source: string }) => (
    <pre data-testid="code">{source}</pre>
  ),
  HeadlineTags: ({ tags }: { tags: [string, { link: string }] }) => (
    <a data-testid="link" href={tags[1].link}>
      {tags[0]}
    </a>
  ),
  ShadedBlock: () => <div />,
  useMobile: () => ({ isMobile }),
  useScrollController: () => ({
    scrollableElement: mockScrollableElement,
    getScrolledTop: mockGetScrolledTop,
  }),
}))

import HomepageCodeTabs from ".."

beforeEach(() => {
  vi.clearAllMocks()
  isMobile = false
})

describe("rendering", () => {
  test("shows the first tab by default", () => {
    const { getAllByTestId, getAllByRole, getByText } = render(
      <HomepageCodeTabs />
    )
    expect(getAllByRole("button")[0]).toHaveTextContent("Create API Route")
    expect(
      getByText(/Expose custom features with REST API routes/)
    ).toBeInTheDocument()
    expect(getAllByTestId("code")).toHaveLength(1)
  })

  test("shows the code of the selected tab", () => {
    const { getByText, getByTestId, queryByText } = render(<HomepageCodeTabs />)
    fireEvent.click(getByText("Integrate Systems", { selector: "span" }))
    expect(getByTestId("code")).toHaveTextContent(
      "syncBrandsFromSystemWorkflow"
    )
    expect(getByTestId("link")).toHaveAttribute(
      "href",
      "/learn/customization/integrate-systems"
    )
    expect(
      queryByText(/Expose custom features with REST API routes/)
    ).not.toBeInTheDocument()
  })
})

describe("scrolling", () => {
  test("doesn't scroll on desktop", () => {
    const { getAllByRole } = render(<HomepageCodeTabs />)
    fireEvent.click(getAllByRole("button")[1])
    expect(mockScrollTo).not.toHaveBeenCalled()
  })

  test("scrolls to the selected tab on mobile", () => {
    isMobile = true
    const { getAllByRole, getAllByTestId } = render(<HomepageCodeTabs />)
    const tab = getAllByRole("button")[1]
    vi.spyOn(tab, "getBoundingClientRect").mockReturnValue({
      top: 300,
    } as DOMRect)
    fireEvent.click(tab)
    expect(mockScrollTo).toHaveBeenLastCalledWith({
      top: 348,
      behavior: "auto",
    })
    expect(getAllByTestId("code")).toHaveLength(1)
  })
})
