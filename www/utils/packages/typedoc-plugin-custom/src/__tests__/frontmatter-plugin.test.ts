import { Application, PageEvent } from "typedoc"
import { describe, expect, it } from "vitest"
import { load } from "../frontmatter-plugin.js"

async function render(
  options: Record<string, unknown>,
  filename = "a/page.mdx"
) {
  const app = await Application.bootstrap({ logLevel: "None" })
  load(app)
  Object.entries(options).forEach(([name, value]) =>
    app.options.setValue(name as "name", value as string)
  )
  const page = new PageEvent({} as never)
  page.filename = filename
  page.contents = "# Title"
  app.renderer.trigger(PageEvent.END, page)

  return page.contents
}

describe("frontmatter-plugin", () => {
  it("adds frontmatter to pages", async () => {
    expect(await render({ frontmatterData: { slug: "/a", tags: ["b"] } })).toBe(
      "---\nslug: /a\ntags:\n  - b\n---\n\n# Title"
    )
  })

  it("accepts a JSON string", async () => {
    expect(await render({ frontmatterData: `{"slug":"/a"}` })).toBe(
      "---\nslug: /a\n---\n\n# Title"
    )
  })

  it("doesn't change pages without data", async () => {
    expect(await render({})).toBe("# Title")
  })

  it("only changes pages matching the pattern", async () => {
    const options = { frontmatterData: { slug: "/a" }, pagesPattern: "^a/" }

    expect(await render(options)).toContain("slug: /a")
    expect(await render(options, "b/page.mdx")).toBe("# Title")
  })

  it.each([[["a"]], [null], ["[]"]])("rejects %j", async (frontmatterData) => {
    await expect(render({ frontmatterData })).rejects.toThrow(
      "Value should be an object"
    )
  })
})
