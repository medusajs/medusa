import { render, screen } from "@testing-library/react"
import * as React from "react"

import { Drawer } from "./drawer"

describe("Drawer", () => {
  it("should give the header close button an accessible name", () => {
    render(
      <Drawer open>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Edit</Drawer.Title>
          </Drawer.Header>
        </Drawer.Content>
      </Drawer>
    )

    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument()
  })

  it("should use the given close button translation", () => {
    render(
      <Drawer open>
        <Drawer.Content>
          <Drawer.Header translations={{ close: "Cerrar" }}>
            <Drawer.Title>Edit</Drawer.Title>
          </Drawer.Header>
        </Drawer.Content>
      </Drawer>
    )

    expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument()
  })
})
