"use client"

import React from "react"
import clsx from "clsx"
import SectionDivider from "../Divider"
import { forwardRef } from "react"
import { WideSection } from "docs-ui"
import { useActiveIntroSection } from "@/providers/active-intro-section"

type SectionContainerProps = {
  children: React.ReactNode
  noTopPadding?: boolean
  noDivider?: boolean
  className?: string
  slug?: string
}

const SectionContainer = forwardRef<HTMLDivElement, SectionContainerProps>(
  function SectionContainer(
    { children, noTopPadding = false, noDivider = false, className, slug },
    ref
  ) {
    const activeIntroSection = useActiveIntroSection()
    // An intro section page renders the whole intro, but its Markdown only has
    // that section, so other sections are excluded from markdown parity checks.
    const markdownIgnore =
      activeIntroSection !== undefined && slug !== activeIntroSection

    return (
      <div
        ref={ref}
        className={clsx(
          "relative pb-4 md:pb-7",
          !noTopPadding && "pt-7",
          className
        )}
        data-testid="section-container"
        data-markdown-ignore={markdownIgnore || undefined}
      >
        <WideSection>{children}</WideSection>
        {!noDivider && <SectionDivider />}
      </div>
    )
  }
)

export default SectionContainer
