import React from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { act, render } from "@testing-library/react"

// mock data
vi.mock("../../../generated/edit-dates.mjs", () => ({
  generatedEditDates: {
    "app/page.mdx": "2026-01-01T00:00:00Z",
    "app/first/page.mdx": "2026-02-02T00:00:00Z",
    "app/second/page.mdx": "2026-03-03T00:00:00Z",
  },
}))

// mock functions
const mockUsePathname = vi.fn(() => "/first")

// mock components
vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}))
vi.mock("docs-ui", () => ({
  EditButton: ({
    filePath,
    editDate,
  }: {
    filePath: string
    editDate: string
  }) => (
    <div
      data-testid="edit-button"
      data-file-path={filePath}
      data-edit-date={editDate}
    />
  ),
}))

import EditButton from ".."

beforeEach(() => {
  vi.clearAllMocks()
  mockUsePathname.mockReturnValue("/first")
})

describe("rendering", () => {
  test.each([
    ["/first", "/first/page.mdx", "2026-02-02T00:00:00Z"],
    ["/first/", "/first/page.mdx", "2026-02-02T00:00:00Z"],
    ["/", "/page.mdx", "2026-01-01T00:00:00Z"],
  ])("renders edit button for path %s", async (pathname, file, editDate) => {
    mockUsePathname.mockReturnValue(pathname)
    const { findByTestId } = render(<EditButton />)
    const editButton = await findByTestId("edit-button")
    expect(editButton).toHaveAttribute(
      "data-file-path",
      `/www/apps/user-guide/app${file}`
    )
    expect(editButton).toHaveAttribute("data-edit-date", editDate)
  })

  test("renders nothing when the page has no edit date", async () => {
    mockUsePathname.mockReturnValue("/unknown")
    const { container } = render(<EditButton />)
    await act(async () => {
      await vi.dynamicImportSettled()
    })
    expect(container).toBeEmptyDOMElement()
  })

  test("updates the edit button when the path changes", async () => {
    const { findByTestId, rerender } = render(<EditButton />)
    await findByTestId("edit-button")

    mockUsePathname.mockReturnValue("/second")
    rerender(<EditButton />)

    await vi.waitFor(async () => {
      expect(await findByTestId("edit-button")).toHaveAttribute(
        "data-edit-date",
        "2026-03-03T00:00:00Z"
      )
    })
  })
})
