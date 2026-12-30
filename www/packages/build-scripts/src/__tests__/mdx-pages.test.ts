import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  copyMdxToPublic,
  generateLlmsFull,
  generateLlmsIndex,
  generateSitemapUrls,
  getMdxPagesLlmsLinks,
  getMdxPageTitle,
  getTitleFromUrl,
  retrieveMdxPages,
} from "../index.js"
import { createProject, Project } from "./project.js"

const baseUrl = "https://docs.medusajs.com/resources"

let project: Project

beforeEach(() => {
  project = createProject({
    "app/page.mdx": "# Home\n",
    "app/cart/page.mdx":
      'import Partial from "./_partials/content.mdx"\n\nexport const metadata = {\n  title: `${pageNumber} Cart`,\n}\n\n# {metadata.title}\n\n<Partial />\n',
    "app/cart/_partials/content.mdx": "Partial content\n",
    "app/cart/_partials/page.mdx": "# Ignored\n",
    "app/cart/component.tsx": "",
    "app/order/page.mdx": "---\nslug: /new-order\n---\n\n# Order\n",
    "app/order/_md-content.mdx": "# Order for Agents\n",
    "generated/.gitkeep": "",
    "public/.gitkeep": "",
  })
})

afterEach(() => {
  project.cleanup()
})

describe("retrieveMdxPages", () => {
  it("returns the URLs of pages using their slugs", () => {
    const pages = retrieveMdxPages({ basePath: project.resolve("app") })
    expect(pages.sort()).toEqual(["", "/cart", "/new-order"])
  })
})

describe("titles", () => {
  it("returns the metadata's title without variables", () => {
    expect(
      getMdxPageTitle({
        url: "/cart",
        filePath: project.resolve("app/cart/page.mdx"),
      })
    ).toBe("Cart")
  })

  it("falls back to a title from the URL", () => {
    expect(
      getMdxPageTitle({
        url: "/recipes/order-export",
        filePath: project.resolve("app/order/page.mdx"),
      })
    ).toBe("Order Export")
  })

  it.each([
    ["/references/auth/provider", "Auth Provider"],
    ["/js-sdk", "Js Sdk"],
    ["", "Home"],
  ])("creates a title from '%s'", (url, expected) => {
    expect(getTitleFromUrl(url)).toBe(expected)
  })
})

describe("generateSitemapUrls", () => {
  it("writes the URLs of pages and the extra paths", async () => {
    await generateSitemapUrls({ extraPaths: ["/references/cart"] })
    const content = project.read("generated/sitemap-urls.mjs")
    const prefix = "export const sitemapUrls = "
    expect(content.startsWith(prefix)).toBe(true)
    const urls = JSON.parse(content.replace(prefix, ""))
    expect(urls).toHaveLength(4)
    expect(urls).toEqual(
      expect.arrayContaining(["", "/cart", "/new-order", "/references/cart"])
    )
  })
})

describe("llms.txt", () => {
  it("returns sorted links of pages and the extra paths", () => {
    expect(
      getMdxPagesLlmsLinks({
        baseUrl,
        extraPaths: ["/references/auth/provider"],
      })
    ).toEqual([
      { title: "Home", url: baseUrl },
      { title: "Cart", url: `${baseUrl}/cart` },
      { title: "New Order", url: `${baseUrl}/new-order` },
      { title: "Auth Provider", url: `${baseUrl}/references/auth/provider` },
    ])
  })

  it("writes the sections that have links", async () => {
    await generateLlmsIndex({
      title: "Medusa",
      description: "The docs",
      sections: [
        { title: "Pages", links: [{ title: "Cart", url: "/cart" }] },
        { title: "Empty", links: [] },
      ],
    })
    expect(project.read("public/llms.txt")).toBe(
      "# Medusa\n\n> The docs\n\n## Pages\n\n- [Cart](/cart)\n"
    )
  })
})

describe("generateLlmsFull", () => {
  it("writes the Markdown of the allowed files", async () => {
    await generateLlmsFull({
      outputPath: project.resolve("public/llms-full.txt"),
      introText: "Intro",
      scanDirs: [
        {
          dir: project.resolve("app"),
          allowedFilesPatterns: [/order/, /cart\/page/],
        },
      ],
    })
    const content = project.read("public/llms-full.txt")
    expect(content).toMatch(/^Intro\n\n# Cart\n[\s\S]*# Order\n$/)
    expect(content).not.toContain("# Home")
    expect(content).not.toContain("for Agents")
  })
})

describe("copyMdxToPublic", () => {
  it("copies pages with their partials inlined", async () => {
    await copyMdxToPublic({
      srcDir: project.resolve("app"),
      destDir: project.resolve("public/raw-mdx"),
    })
    expect(project.read("public/raw-mdx/page.mdx")).toContain("# Home")
    expect(project.read("public/raw-mdx/cart/page.mdx")).toContain(
      "Partial content"
    )
    expect(project.read("public/raw-mdx/order/_md-content.mdx")).toContain(
      "# Order for Agents"
    )
    expect(project.exists("public/raw-mdx/cart/component.tsx")).toBe(false)
    expect(project.exists("public/raw-mdx/cart/_partials/content.mdx")).toBe(
      false
    )
  })
})
