import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "@testing-library/react"

// mock functions
const mockSwrFetcher = vi.hoisted(() => vi.fn())
const mockUseSWR = vi.fn((...args: unknown[]) => ({
  data: undefined as unknown,
  error: undefined as unknown,
  isLoading: false,
}))
const mockNotFound = vi.fn(() => {
  throw new Error("NOT_FOUND")
})

// mock components
vi.mock("swr", () => ({
  default: (...args: unknown[]) => mockUseSWR(...args),
}))
vi.mock("next/navigation", () => ({
  notFound: () => mockNotFound(),
}))
vi.mock("docs-ui", () => ({
  Loading: () => <div data-testid="loading" />,
  ReferenceContent: ({ page }: { page: { title: string } }) => (
    <div data-testid="reference-content">{page.title}</div>
  ),
  swrFetcher: mockSwrFetcher,
}))
vi.mock("../../../config", () => ({
  config: { basePath: "/resources" },
}))

import { ReferenceJSON } from ".."

beforeEach(() => {
  vi.clearAllMocks()
})

describe("rendering", () => {
  test("fetches the reference by its slug", () => {
    render(<ReferenceJSON slug={["js-sdk", "admin", "product"]} />)
    expect(mockUseSWR).toHaveBeenCalledWith(
      "/resources/api/references/js-sdk/admin/product",
      mockSwrFetcher
    )
  })

  test("renders loading while the reference is loading", () => {
    mockUseSWR.mockReturnValueOnce({
      data: undefined,
      error: undefined,
      isLoading: true,
    })
    const { getByTestId, queryByTestId } = render(
      <ReferenceJSON slug={["js-sdk"]} />
    )
    expect(getByTestId("loading")).toBeInTheDocument()
    expect(queryByTestId("reference-content")).not.toBeInTheDocument()
  })

  test("renders the reference's content once loaded", () => {
    mockUseSWR.mockReturnValueOnce({
      data: { title: "JS SDK" },
      error: undefined,
      isLoading: false,
    })
    const { getByTestId, queryByTestId } = render(
      <ReferenceJSON slug={["js-sdk"]} />
    )
    expect(getByTestId("reference-content")).toHaveTextContent("JS SDK")
    expect(queryByTestId("loading")).not.toBeInTheDocument()
  })

  test("keeps the loaded content when revalidation fails", () => {
    mockUseSWR.mockReturnValueOnce({
      data: { title: "JS SDK" },
      error: new Error("Network error"),
      isLoading: false,
    })
    const { getByTestId } = render(<ReferenceJSON slug={["js-sdk"]} />)
    expect(getByTestId("reference-content")).toHaveTextContent("JS SDK")
  })

  test.each([
    [
      "the API returns an error",
      { error: { name: "not_found", message: "Not found" } },
      undefined,
    ],
    ["the request fails", undefined, new Error("Network error")],
  ])("shows not found when %s", (_, data, error) => {
    mockUseSWR.mockReturnValue({ data, error, isLoading: false })
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(() => render(<ReferenceJSON slug={["unknown"]} />)).toThrow(
      "NOT_FOUND"
    )
    expect(mockNotFound).toHaveBeenCalled()
    consoleSpy.mockRestore()
  })
})
