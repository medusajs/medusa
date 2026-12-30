import React from "react"
import { describe, expect, test } from "vitest"
import { render } from "@testing-library/react"

type SvgComponent = React.ComponentType<{ className?: string }>

const illustrations = import.meta.glob<{ default: SvgComponent }>(
  [
    "../CloudSection/Illustrations/*.tsx",
    "../CommerceModulesSection/Newsletter/Code/index.tsx",
    "../DocsAssistant/ArrowUpMini/index.tsx",
    "../FrameworkSection/Icon/index.tsx",
    "../RecipesSection/Icons/*.tsx",
    "../StartPrompt/Icons/*/index.tsx",
  ],
  { eager: true }
)

// These illustrations have a fixed style and don't accept a class name.
const fixedIllustrations = [
  "../CommerceModulesSection/Newsletter/Code/index.tsx",
  "../FrameworkSection/Icon/index.tsx",
  "../RecipesSection/Icons/section.tsx",
]

const allPaths = Object.keys(illustrations)
const customizablePaths = allPaths.filter(
  (path) =>
    !fixedIllustrations.includes(path) && !path.startsWith("../StartPrompt")
)
const cloudPaths = allPaths.filter((path) => path.startsWith("../CloudSection"))

describe("rendering", () => {
  test.each(allPaths)("%s renders an svg", (path) => {
    const Illustration = illustrations[path].default
    const { container } = render(<Illustration />)
    expect(container.children).toHaveLength(1)
    expect(container.querySelector("svg")).not.toBeEmptyDOMElement()
  })

  test.each(customizablePaths)("%s passes the class name", (path) => {
    const Illustration = illustrations[path].default
    const { container } = render(<Illustration className="test-class" />)
    expect(container.querySelector("svg")).toHaveClass("test-class")
  })

  test.each(cloudPaths)("%s has an accessible name", (path) => {
    const Illustration = illustrations[path].default
    const { getByRole } = render(<Illustration />)
    expect(getByRole("img")).toHaveAccessibleName(/illustration$/)
  })
})
