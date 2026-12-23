import { fireEvent, render, screen } from "@testing-library/react"
import * as React from "react"

import { Input } from "./input"

describe("Input", () => {
  it("should render the component", () => {
    render(<Input />)
    expect(screen.getByRole("textbox")).toBeInTheDocument()
  })

  it("should use the given password toggle translations", () => {
    render(
      <Input
        type="password"
        translations={{ showPassword: "Mostrar", hidePassword: "Ocultar" }}
      />
    )

    const toggle = screen.getByRole("button", { name: "Mostrar" })
    fireEvent.click(toggle)
    expect(screen.getByRole("button", { name: "Ocultar" })).toBeInTheDocument()
  })
})
