import React from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render, waitFor } from "@testing-library/react"

// mock functions
const mockFetch = vi.fn()

// mock components
vi.mock("docs-ui", () => ({
  Button: ({
    onClick,
    disabled,
    children,
  }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Hr: () => <hr />,
}))
vi.mock("../Entry", () => ({
  default: ({ entry }: { entry: { title: string } }) => (
    <div data-testid="entry">{entry.title}</div>
  ),
}))
vi.mock("../../../utils/base-path-url", () => ({
  basePathUrl: (path: string) => `/cloud${path}`,
}))

import Changelog from ".."
import type { ChangelogPage } from "../../../utils/changelog"

const createPage = (
  dates: string[],
  options: Partial<ChangelogPage> = {}
): ChangelogPage => ({
  entries: dates.map((date) => ({
    id: date,
    date,
    displayDate: date,
    title: `Entry ${date}`,
    content: "",
    summary: null,
    image: null,
  })),
  page: 1,
  limit: 2,
  count: 4,
  has_more: true,
  ...options,
})

const initialPage = createPage(["2026-08-10", "2026-08-05"])

const mockResponse = (page: ChangelogPage) => ({
  ok: true,
  json: async () => page,
})

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal("fetch", mockFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("rendering", () => {
  test("renders the initial entries with separators between them", () => {
    const { container, getAllByTestId } = render(
      <Changelog initialPage={initialPage} />
    )
    expect(getAllByTestId("entry").map((entry) => entry.textContent)).toEqual([
      "Entry 2026-08-10",
      "Entry 2026-08-05",
    ])
    expect(container.querySelectorAll("hr")).toHaveLength(1)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("doesn't render the load more button on the last page", () => {
    const { queryByRole } = render(
      <Changelog initialPage={{ ...initialPage, has_more: false }} />
    )
    expect(queryByRole("button")).not.toBeInTheDocument()
  })
})

describe("loading more", () => {
  test("appends the next page and hides the button on the last page", async () => {
    mockFetch.mockResolvedValue(
      mockResponse(
        createPage(["2026-08-04", "2026-08-03"], { page: 2, has_more: false })
      )
    )
    const { getByRole, getAllByTestId, queryByRole } = render(
      <Changelog initialPage={initialPage} />
    )
    fireEvent.click(getByRole("button"))

    await waitFor(() => expect(getAllByTestId("entry")).toHaveLength(4))
    expect(mockFetch).toHaveBeenCalledWith(
      "/cloud/api/changelog?page=2&limit=2"
    )
    expect(queryByRole("button")).not.toBeInTheDocument()
  })

  test("requests the following page on each load", async () => {
    mockFetch
      .mockResolvedValueOnce(
        mockResponse(createPage(["2026-08-04"], { page: 2 }))
      )
      .mockResolvedValueOnce(
        mockResponse(createPage(["2026-08-03"], { page: 3 }))
      )
    const { getByRole, getAllByTestId } = render(
      <Changelog initialPage={initialPage} />
    )
    fireEvent.click(getByRole("button"))
    await waitFor(() => expect(getAllByTestId("entry")).toHaveLength(3))
    fireEvent.click(getByRole("button"))
    await waitFor(() => expect(getAllByTestId("entry")).toHaveLength(4))

    expect(mockFetch).toHaveBeenLastCalledWith(
      "/cloud/api/changelog?page=3&limit=2"
    )
  })

  test("skips entries that are already rendered", async () => {
    mockFetch.mockResolvedValue(
      mockResponse(createPage(["2026-08-05", "2026-08-04"], { page: 2 }))
    )
    const { getByRole, getAllByTestId } = render(
      <Changelog initialPage={initialPage} />
    )
    fireEvent.click(getByRole("button"))

    await waitFor(() =>
      expect(getAllByTestId("entry").map((entry) => entry.textContent)).toEqual(
        ["Entry 2026-08-10", "Entry 2026-08-05", "Entry 2026-08-04"]
      )
    )
  })

  test("disables the button while loading", async () => {
    let resolveFetch: (value: unknown) => void = () => {}
    mockFetch.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve
      })
    )
    const { getByRole } = render(<Changelog initialPage={initialPage} />)
    fireEvent.click(getByRole("button"))
    expect(getByRole("button")).toBeDisabled()
    expect(getByRole("button")).toHaveTextContent("Loading...")

    resolveFetch(mockResponse(createPage(["2026-08-04"], { page: 2 })))
    await waitFor(() => expect(getByRole("button")).toBeEnabled())
    expect(getByRole("button")).toHaveTextContent("Load more")
  })

  test.each([
    ["the response isn't successful", async () => ({ ok: false, status: 500 })],
    [
      "the request fails",
      async () => {
        throw new Error("Network error")
      },
    ],
  ])("shows an error when %s, then allows retrying", async (_, response) => {
    mockFetch
      .mockImplementationOnce(response)
      .mockResolvedValueOnce(
        mockResponse(createPage(["2026-08-04"], { page: 2 }))
      )
    const { getByRole, getAllByTestId, findByText, queryByText } = render(
      <Changelog initialPage={initialPage} />
    )
    fireEvent.click(getByRole("button"))
    await findByText(/Couldn't load more changelog entries/)
    expect(getAllByTestId("entry")).toHaveLength(2)

    fireEvent.click(getByRole("button"))
    await waitFor(() => expect(getAllByTestId("entry")).toHaveLength(3))
    expect(mockFetch).toHaveBeenLastCalledWith(
      "/cloud/api/changelog?page=2&limit=2"
    )
    expect(
      queryByText(/Couldn't load more changelog entries/)
    ).not.toBeInTheDocument()
  })
})
