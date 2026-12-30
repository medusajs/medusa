import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

import HomepageEdges from ".."

describe("rendering", () => {
  test("renders an edge in each corner", () => {
    const { container } = render(<HomepageEdges />)
    expect(container.children).toHaveLength(4)
    expect(container.children[0]).toHaveClass("-top-px", "-left-px")
    expect(container.children[1]).toHaveClass("-top-px", "-right-px")
    expect(container.children[2]).toHaveClass("-bottom-px", "-left-px")
    expect(container.children[3]).toHaveClass("-bottom-px", "-right-px")
  })

  test("passes the class name to all edges", () => {
    const { container } = render(<HomepageEdges className="test-class" />)
    expect(container.querySelectorAll(".test-class")).toHaveLength(4)
  })
})
