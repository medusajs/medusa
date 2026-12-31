// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  findAllPageHeadings,
  findMetadataTitle,
  findPageHeading,
  findPageTitle,
} from "../find-title.js"
import { getFileSlugSync } from "../get-file-slug-sync.js"
import { getFileSlug } from "../get-file-slug.js"
import {
  getFrontMatter,
  getFrontMatterFromString,
  getFrontMatterSync,
} from "../get-front-matter.js"

const pageWithFrontMatter = `---
slug: /new-slug
sidebar_position: 2
tags:
  - cart
---

# Page
`
const pageWithMetadata =
  "export const metadata = {\n  title: `Metadata Title`,\n}\n\n# {metadata.title}\n"

let dir: string
let frontMatterFile: string
let metadataFile: string

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "docs-utils-"))
  frontMatterFile = path.join(dir, "front-matter.mdx")
  metadataFile = path.join(dir, "metadata.mdx")
  writeFileSync(frontMatterFile, pageWithFrontMatter)
  writeFileSync(metadataFile, pageWithMetadata)
})

afterAll(() => {
  rmSync(dir, { recursive: true })
})

describe("titles", () => {
  it("finds the metadata's title", () => {
    expect(findMetadataTitle(pageWithMetadata)).toBe("Metadata Title")
    expect(findMetadataTitle("# Page")).toBeUndefined()
  })

  it("finds the first heading", () => {
    expect(findPageHeading("Content\n\n# First\n\n# Second")).toBe("First")
    expect(findPageHeading("Content")).toBeUndefined()
  })

  it("prefers the metadata's title over the heading", () => {
    expect(findPageTitle(metadataFile)).toBe("Metadata Title")
    expect(findPageTitle(frontMatterFile)).toBe("Page")
  })

  it("finds all headings of a level", () => {
    const content = "# One\n\n## Two\n\ntext ## no\n\n### Three\n\n## Four"
    expect(findAllPageHeadings({ content })).toEqual(["One"])
    expect(findAllPageHeadings({ content, level: 2 })).toEqual(["Two", "Four"])
  })
})

describe("front matter", () => {
  const expected = {
    slug: "/new-slug",
    sidebar_position: 2,
    tags: ["cart"],
  }

  it("reads the front matter of files and strings", async () => {
    expect(await getFrontMatter(frontMatterFile)).toEqual(expected)
    expect(getFrontMatterSync(frontMatterFile)).toEqual(expected)
    expect(await getFrontMatterFromString(pageWithFrontMatter)).toEqual(
      expected
    )
  })

  it("returns an empty object without front matter", async () => {
    expect(await getFrontMatter(metadataFile)).toEqual({})
    expect(getFrontMatterSync(metadataFile)).toEqual({})
  })

  it("reads the slug", async () => {
    expect(await getFileSlug(frontMatterFile)).toBe("/new-slug")
    expect(getFileSlugSync(frontMatterFile)).toBe("/new-slug")
    expect(await getFileSlug(metadataFile)).toBeUndefined()
    expect(getFileSlugSync(metadataFile)).toBeUndefined()
  })
})
