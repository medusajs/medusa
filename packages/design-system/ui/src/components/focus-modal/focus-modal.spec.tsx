import { render, screen } from "@testing-library/react"
import * as React from "react"

import { FocusModal } from "./focus-modal"

describe("FocusModal", () => {
  it("should give the header close button an accessible name", () => {
    render(
      <FocusModal open>
        <FocusModal.Content>
          <FocusModal.Header>
            <FocusModal.Title>Edit</FocusModal.Title>
          </FocusModal.Header>
        </FocusModal.Content>
      </FocusModal>
    )

    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument()
  })
})
