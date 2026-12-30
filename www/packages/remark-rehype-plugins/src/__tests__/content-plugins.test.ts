import rehypeMdxCodeProps from "rehype-mdx-code-props"
import remarkDirective from "remark-directive"
import type { CloudinaryConfig } from "types"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  cloudinaryImgRehypePlugin,
  mdContentOverrideRehypePlugin,
  pageNumberRehypePlugin,
  recmaInjectMdxDataPlugin,
  remarkAttachFrontmatterDataPlugin,
  resolveAdmonitionsPlugin,
  validateHighlightsPlugin,
} from "../index.js"
import { compileMdx, createProject } from "./utils.js"

describe("resolveAdmonitionsPlugin", () => {
  const resolve = async (content: string) =>
    compileMdx(content, {
      remarkPlugins: [remarkDirective, resolveAdmonitionsPlugin],
    })

  it.each([
    [":::note", "Note"],
    [":::tip", "Tip"],
    [":::warning", "Warning"],
    [":::note[Custom Title]", "Custom Title"],
  ])("converts %s to a note titled %s", async (directive, title) => {
    const output = await resolve(`${directive}\n\nContent\n\n:::`)
    expect(output).toMatch(new RegExp(`Note[^>]* title="${title}"`))
    expect(output).toContain("Content")
    expect(output.split(title === "Note" ? "Custom" : title)).toHaveLength(
      title === "Note" ? 1 : 2
    )
  })

  it("ignores other directives", async () => {
    expect(await resolve(":::other\n\nContent\n\n:::")).not.toContain("title=")
  })
})

describe("cloudinaryImgRehypePlugin", () => {
  const src =
    "https://res.cloudinary.com/test-cloud/image/upload/v123/Medusa%20Docs/image.png"
  const transform = async (config?: Partial<CloudinaryConfig>, url = src) =>
    compileMdx(`![Image](${url})`, {
      rehypePlugins: [
        [cloudinaryImgRehypePlugin, { cloudinaryConfig: config }],
      ],
    })

  it("adds the transformations to the image", async () => {
    const output = await transform({
      flags: ["fl_lossy", "f_auto"],
      roundCorners: 16,
      resize: { action: "pad", aspectRatio: "16:9" },
    } as Partial<CloudinaryConfig>)
    expect(output).toContain(
      "https://res.cloudinary.com/test-cloud/image/upload/fl_lossy/f_auto/r_16/ar_16:9,c_pad/"
    )
    expect(output).toContain("Medusa%20Docs/image.png")
  })

  it("uses the configured cloud and size", async () => {
    const output = await transform({
      cloudName: "other",
      resize: { action: "scale", width: 100, height: 50 },
    } as Partial<CloudinaryConfig>)
    expect(output).toContain("res.cloudinary.com/other/image/upload/")
    expect(output).toMatch(/c_scale,h_50,w_100/)
  })

  it("doesn't change other images or images without a configuration", async () => {
    expect(await transform({}, "https://a.com/image.png")).toContain(
      `src="https://a.com/image.png"`
    )
    expect(await transform()).toContain(`src="${src}"`)
  })
})

describe("mdContentOverrideRehypePlugin", () => {
  let project: ReturnType<typeof createProject>

  beforeAll(() => {
    project = createProject({
      "app/override/_md-content.mdx": "",
      "app/normal/page.mdx": "",
    })
  })

  afterAll(() => {
    project.cleanup()
  })

  const wrap = async (page: string) =>
    compileMdx(`export const a = 1\n\n# Page`, {
      cwd: project.root,
      page,
      rehypePlugins: [mdContentOverrideRehypePlugin],
    })

  it("hides the content of overridden pages from Markdown tools", async () => {
    const output = await wrap("app/override/page.mdx")
    expect(output).toMatch(/data-markdown-ignore=""[^>]*>[\s\S]*Page/)
    expect(output).toContain("export const a = 1")
  })

  it.each(["app/normal/page.mdx", "app/override/_md-content.mdx"])(
    "doesn't change %s",
    async (page) => {
      expect(await wrap(page)).not.toContain("data-markdown-ignore")
    }
  )
})

describe("pageNumberRehypePlugin", () => {
  const sidebar = [
    { type: "separator" as const },
    {
      type: "category" as const,
      title: "Learn",
      number: "1.",
      children: [
        { type: "link" as const, title: "Cart", path: "/cart", number: "1.1." },
      ],
    },
    { type: "link" as const, title: "Home", path: "/", number: "2." },
  ]

  it.each([
    ["app/cart/page.mdx", "1.1."],
    ["app/page.mdx", "2."],
    ["app/missing/page.mdx", ""],
  ])("exports the number of %s", async (page, expected) => {
    expect(
      await compileMdx("# Page", {
        cwd: "/project",
        page,
        rehypePlugins: [[pageNumberRehypePlugin, { sidebar }]],
      })
    ).toContain(`export const pageNumber = "${expected}"`)
  })
})

describe("recmaInjectMdxDataPlugin", () => {
  const content = "---\nslug: /new\ntoc_max_depth: 2\n---\n\n# Page\n\nContent"
  const toc = [
    {
      depth: 1,
      value: "Page",
      id: "page",
      children: [
        {
          depth: 2,
          value: "Section",
          id: "section",
          children: [{ depth: 3, value: "Nested", id: "nested" }],
        },
      ],
    },
  ]
  const inject = async (source = content, options = {}, compileOptions = {}) =>
    compileMdx(source, {
      data: { toc: structuredClone(toc) },
      remarkPlugins: [remarkAttachFrontmatterDataPlugin],
      recmaPlugins: [[recmaInjectMdxDataPlugin, options]],
      ...compileOptions,
    })

  it("injects the front matter and the table of contents", async () => {
    const output = await inject()
    expect(output).toMatch(/import \{\s*InjectedMDXData\s*\} from "docs-ui"/)
    expect(output).toContain("<InjectedMDXData")
    expect(output).toContain(`slug: "/new"`)
    expect(output).toContain(`title: "Section"`)
    expect(output).not.toContain(`title: "Page"`)
    expect(output).not.toContain(`title: "Nested"`)
  })

  it("includes nested headings up to the default depth", async () => {
    expect(await inject("# Page\n\nContent")).toContain(`title: "Nested"`)
  })

  it("omits the table of contents of pages that generate it", async () => {
    expect(
      await inject("---\ngenerate_toc: true\n---\n\n# Page\n\nContent")
    ).toContain("toc={[]}")
  })

  it("injects the data in compiled remote content", async () => {
    const output = await inject(
      content,
      { isRemoteMdx: true, mode: "production" },
      { jsx: false }
    )
    expect(output).not.toContain("docs-ui")
    expect(output).toMatch(
      /_jsx\(_components\.InjectedMDXData, \{\s*frontmatter: \{\s*slug: "\/new"/
    )
  })
})

describe("validateHighlightsPlugin", () => {
  const validate = async (
    highlights: string,
    options = {},
    beforeContent = ""
  ) =>
    compileMdx(
      `${beforeContent}\`\`\`ts highlights={${highlights}}\nconst a = 1\nconst b = 2\n\`\`\``,
      {
        rehypePlugins: [
          [rehypeMdxCodeProps, { tagName: "code" }],
          [validateHighlightsPlugin, options],
        ],
      }
    )

  it.each([
    `[["1", "a", "The variable"]]`,
    `[["1", "a", "First"], ["2", "const b", "Second"]]`,
    `[["2", "", "The line"]]`,
    "undefinedVariable",
  ])("accepts %s", async (highlights) => {
    await expect(validate(highlights)).resolves.toBeDefined()
  })

  it.each([
    [`[["3", "a", ""]]`, "Highlight line number 3 not found in code"],
    [`[["2", "a =", ""]]`, "Highlight text a = not found in line 2"],
    [`[["one", "a", ""]]`, "Highlight line number must be a number"],
  ])("rejects %s", async (highlights, message) => {
    await expect(validate(highlights)).rejects.toThrow(message)
  })

  it("validates highlights in variables", async () => {
    await expect(
      validate(
        "codeHighlights",
        {},
        `export const codeHighlights = [["1", "b", ""]]\n\n`
      )
    ).rejects.toThrow("Highlight text b not found in line 1")
  })

  it("adds the code to the error when it's verbose", async () => {
    await expect(
      validate(`[["3", "a", ""]]`, { verbose: true })
    ).rejects.toThrow("const b = 2")
  })
})
