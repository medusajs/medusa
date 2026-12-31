import { fireEvent, render, screen } from "@testing-library/react"
import * as React from "react"

import { DatePicker } from "./date-picker"

describe("DatePicker", () => {
  it("should not call onChange when the value prop changes", () => {
    const onChange = vi.fn()

    const { rerender } = render(
      <DatePicker
        aria-label="Date"
        value={new Date(2026, 10, 1)}
        onChange={onChange}
      />
    )

    rerender(<DatePicker aria-label="Date" value={null} onChange={onChange} />)
    rerender(
      <DatePicker
        aria-label="Date"
        value={new Date(2026, 10, 2)}
        onChange={onChange}
      />
    )

    expect(onChange).not.toHaveBeenCalled()
  })

  it("should call onChange once with null when cleared", () => {
    const onChange = vi.fn()

    render(
      <DatePicker
        aria-label="Date"
        value={new Date(2026, 10, 1)}
        onChange={onChange}
      />
    )

    const buttons = screen.getAllByRole("button")
    fireEvent.click(buttons[buttons.length - 1])

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it("should keep the default value on mount", () => {
    const onChange = vi.fn()

    render(
      <React.StrictMode>
        <DatePicker
          aria-label="Date"
          defaultValue={new Date(2026, 9, 1)}
          onChange={onChange}
        />
      </React.StrictMode>
    )

    expect(screen.getAllByRole("spinbutton").map((s) => s.textContent)).toEqual(
      ["10", "1", "2026"]
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([null, undefined])(
    "should clear the field when the value prop changes to %s",
    (value) => {
      const { rerender } = render(
        <DatePicker aria-label="Date" value={new Date(2026, 9, 1)} />
      )

      rerender(<DatePicker aria-label="Date" value={value} />)

      expect(
        screen.getAllByRole("spinbutton").map((s) => s.textContent)
      ).toEqual(["mm", "dd", "yyyy"])
    }
  )

  it("should prefer a null value over the default value", () => {
    render(
      <DatePicker
        aria-label="Date"
        value={null}
        defaultValue={new Date(2026, 9, 1)}
      />
    )

    expect(screen.getAllByRole("spinbutton").map((s) => s.textContent)).toEqual(
      ["mm", "dd", "yyyy"]
    )
  })
})
