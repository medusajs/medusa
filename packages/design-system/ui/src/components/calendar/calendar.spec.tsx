import { render, screen } from "@testing-library/react"
import * as React from "react"

import { Calendar } from "./calendar"

describe("Calendar", () => {
  it("should select the new date when the value prop changes", () => {
    const { rerender } = render(<Calendar value={new Date(2026, 9, 1)} />)

    rerender(<Calendar value={new Date(2026, 9, 3)} />)

    expect(
      screen.getByRole("gridcell", { selected: true }).textContent
    ).toEqual("3")
  })

  it("should keep the default value on mount", () => {
    render(
      <React.StrictMode>
        <Calendar defaultValue={new Date(2026, 9, 1)} />
      </React.StrictMode>
    )

    expect(
      screen.getByRole("gridcell", { selected: true }).textContent
    ).toEqual("1")
  })

  it.each([null, undefined])(
    "should clear the selection when the value prop changes to %s",
    (value) => {
      const { rerender } = render(<Calendar value={new Date(2026, 9, 1)} />)

      rerender(<Calendar value={value} />)

      expect(screen.queryByRole("gridcell", { selected: true })).toBeNull()
    }
  )
})
