import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import getSlugs from "../get-slugs.mjs"

let basePath: string

const createPage = (dir: string, content: string, fileName = "page.mdx") => {
  mkdirSync(path.join(basePath, dir), { recursive: true })
  writeFileSync(path.join(basePath, dir, fileName), content)
}

const withSlug = (slug: string) => `---\nslug: ${slug}\n---\n\n# Page\n`

beforeEach(() => {
  basePath = mkdtempSync(path.join(tmpdir(), "get-slugs-"))
})

afterEach(() => {
  rmSync(basePath, { recursive: true })
})

describe("getSlugs", () => {
  test("returns the changed slugs of nested pages", async () => {
    createPage("first", withSlug("/new-first"))
    createPage("first/second", withSlug("/new-second"))
    const slugs = await getSlugs({ basePath })

    expect(slugs).toHaveLength(2)
    expect(slugs).toEqual(
      expect.arrayContaining([
        {
          origSlug: "/first",
          newSlug: "/new-first",
          filePath: path.join(basePath, "first/page.mdx"),
        },
        {
          origSlug: "/first/second",
          newSlug: "/new-second",
          filePath: path.join(basePath, "first/second/page.mdx"),
        },
      ])
    )
  })

  test("ignores pages without a slug and other files", async () => {
    createPage("first", "# Page\n")
    createPage("second", withSlug("/new-second"), "_md-content.mdx")
    expect(await getSlugs({ basePath })).toEqual([])
  })

  test.each(["references/medusa", "references/types"])(
    "ignores pages in %s",
    async (dir) => {
      createPage(dir, withSlug("/new"))
      expect(await getSlugs({ basePath })).toEqual([])
    }
  )

  test("searches only the passed directory", async () => {
    createPage("first", withSlug("/new-first"))
    createPage("second", withSlug("/new-second"))
    const slugs = await getSlugs({
      basePath,
      dir: path.join(basePath, "second"),
    })
    expect(slugs.map(({ origSlug }) => origSlug)).toEqual(["/second"])
  })
})
