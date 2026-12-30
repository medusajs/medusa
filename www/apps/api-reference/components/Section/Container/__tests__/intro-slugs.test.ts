import fs from "fs"
import path from "path"
import { describe, expect, test } from "vitest"
import { apiRefIntroSections } from "@/utils/api-ref-paths"
import { AREAS } from "@/utils/area"

describe("intro MDX section containers", () => {
  test.each(AREAS)(
    "%s: each section container's slug matches its heading",
    (area) => {
      const content = fs.readFileSync(
        path.join(process.cwd(), "markdown", `${area}.mdx`),
        "utf-8"
      )
      const containerSlugs = [
        ...content.matchAll(/^<SectionContainer slug="([^"]+)"/gm),
      ].map((match) => match[1])

      expect(containerSlugs).toEqual(
        apiRefIntroSections[area].map((section) => section.slug)
      )
    }
  )
})
