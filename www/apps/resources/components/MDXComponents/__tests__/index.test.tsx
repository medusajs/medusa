import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"
import { H1, MDXComponents as UiMdxComponents } from "docs-ui"

import MDXComponents from ".."

describe("components", () => {
  test("includes the shared MDX components", () => {
    const { h1: _, ...sharedComponents } = UiMdxComponents
    expect(Object.keys(MDXComponents)).toEqual(
      expect.arrayContaining(Object.keys(sharedComponents))
    )
  })

  test.each([
    "CommerceModuleSections",
    "EventHeader",
    "TypeList",
    "WorkflowDiagram",
    "SourceCodeLink",
    "CodeTabs",
    "CodeTab",
    "Table",
    "Badge",
    "Tooltip",
    "CopyGeneratedSnippetButton",
    "BadgesList",
    "EnterpriseNotice",
    "PermissionsBadge",
    "InjectedMDXData",
  ])("includes the %s component", (name) => {
    expect(MDXComponents[name]).toBeDefined()
  })
})

describe("h1", () => {
  test("renders the content variant of the heading", () => {
    const Heading = MDXComponents.h1 as React.FC<React.PropsWithChildren>
    const { container } = render(<Heading>Title</Heading>)
    const { container: expected } = render(<H1 variant="content">Title</H1>)
    expect(container.querySelector("h1")).toHaveTextContent("Title")
    expect(container.innerHTML).toBe(expected.innerHTML)
  })
})
