import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import {
  addUrlToRelativeLink,
  changeLinksToHtmlMdPlugin,
  crossProjectLinksPlugin,
  enterpriseNoticeLinkFixerPlugin,
  localLinksRehypePlugin,
  prerequisitesLinkFixerPlugin,
  typeListLinkFixerPlugin,
  workflowDiagramLinkFixerPlugin,
} from "../index.js"
import { compileMdx, createProject } from "./utils.js"

const baseUrl = "https://docs.medusajs.com"

let project: ReturnType<typeof createProject>

beforeAll(() => {
  project = createProject({
    "app/page.mdx": "# Home\n",
    "app/cart/page.mdx": "# Cart\n",
    "app/order/page.mdx": "---\nslug: /new-order\n---\n\n# Order\n",
  })
})

afterAll(() => {
  project.cleanup()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("addUrlToRelativeLink", () => {
  it.each([
    ["/cart", `${baseUrl}/cart`],
    ["#cart", "#cart"],
    ["https://medusajs.com", "https://medusajs.com"],
  ])("converts %s to %s", async (link, expected) => {
    expect(
      await compileMdx(`[Link](${link})`, {
        remarkPlugins: [[addUrlToRelativeLink, { url: baseUrl }]],
      })
    ).toContain(`href="${expected}"`)
  })
})

describe("changeLinksToHtmlMdPlugin", () => {
  it.each([
    [`${baseUrl}/cart`, `${baseUrl}/cart/index.html.md`],
    [`${baseUrl}/cart/`, `${baseUrl}/cart/index.html.md`],
    [`${baseUrl}/cart?a=b#c`, `${baseUrl}/cart/index.html.md?a=b#c`],
    [`${baseUrl}/cart/index.html.md`, `${baseUrl}/cart/index.html.md`],
    [`${baseUrl}/api/store/carts`, `${baseUrl}/api/store/carts`],
    [`${baseUrl}/api/admin#carts`, `${baseUrl}/api/admin#carts`],
    ["https://medusajs.com/cart", "https://medusajs.com/cart"],
  ])("converts %s to %s", async (link, expected) => {
    expect(
      await compileMdx(`[Link](${link})`, {
        remarkPlugins: [changeLinksToHtmlMdPlugin],
      })
    ).toContain(`href="${expected}"`)
  })
})

describe("crossProjectLinksPlugin", () => {
  const options = {
    baseUrl,
    projectUrls: {
      resources: { url: "https://resources.medusajs.com" },
      docs: { url: baseUrl, path: "" },
    },
  }
  const fixLinks = async (content: string, pluginOptions = {}) =>
    compileMdx(content, {
      rehypePlugins: [
        [crossProjectLinksPlugin, { ...options, ...pluginOptions }],
      ],
    })

  it.each([
    ["!resources!/cart#a", "https://resources.medusajs.com/resources/cart#a"],
    ["!docs!/learn", `${baseUrl}/learn`],
    ["!user-guide!/orders", `${baseUrl}/user-guide/orders`],
    ["/cart", "/cart"],
  ])("converts the link %s to %s", async (link, expected) => {
    expect(await fixLinks(`[Link](${link})`)).toContain(`href="${expected}"`)
  })

  it("uses only the base URL when enabled", async () => {
    expect(
      await fixLinks("[Link](!resources!/cart)", { useBaseUrl: true })
    ).toContain(`href="${baseUrl}/resources/cart"`)
  })

  it.each([
    `<Card href="!ui!/button" />`,
    `<CardList items={[{ title: "Button", href: "!ui!/button" }]} />`,
    `<Prerequisites items={[{ text: "Button", link: "!ui!/button" }]} />`,
    `<WorkflowDiagram workflow={{ steps: [{ link: "!ui!/button" }] }} />`,
    `<TypeList types={[{ children: [{ type: "!ui!/button" }] }]} />`,
  ])("fixes the links of %s", async (content) => {
    const output = await fixLinks(content)
    expect(output).toContain(`"${baseUrl}/ui/button"`)
    expect(output).not.toContain("!ui!")
  })

  it("doesn't change other components", async () => {
    expect(await fixLinks(`<Other href="!ui!/button" />`)).toContain(
      `"!ui!/button"`
    )
  })
})

describe("localLinksRehypePlugin", () => {
  const fixLink = async (link: string, options = {}) =>
    compileMdx(`[Link](${link})`, {
      cwd: project.root,
      page: "app/recipes/page.mdx",
      rehypePlugins: [[localLinksRehypePlugin, options]],
    })

  it.each([
    ["../cart/page.mdx", "/cart"],
    ["../cart/page.mdx#section", "/cart#section"],
    ["../order/page.mdx#section", "/new-order#section"],
    ["../page.mdx", "/"],
    ["../missing/page.mdx", "/missing"],
    ["/cart", "/cart"],
    ["https://medusajs.com", "https://medusajs.com"],
  ])("converts %s to %s", async (link, expected) => {
    expect(await fixLink(link)).toContain(`href="${expected}"`)
  })

  it("reads slugs from the remote files", async () => {
    const mockFetch = vi.fn(
      async () => new Response("---\nslug: /remote-cart\n---\n")
    )
    vi.stubGlobal("fetch", mockFetch)
    expect(
      await fixLink("../cart/page.mdx", { r2BaseUrl: "https://r2.com" })
    ).toContain(`href="/remote-cart"`)
    expect(mockFetch).toHaveBeenCalledWith("https://r2.com/cart/page.mdx")
  })

  it("uses the file's path when the remote file can't be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Failed")))
    expect(
      await fixLink("../cart/page.mdx", { r2BaseUrl: "https://r2.com" })
    ).toContain(`href="/cart"`)
  })

  it("uses the filePath option for content without a path", async () => {
    expect(
      await compileMdx("[Link](../order/page.mdx)", {
        rehypePlugins: [
          [
            localLinksRehypePlugin,
            {
              filePath: `${project.root}/app/recipes/page.mdx`,
              basePath: `${project.root}/app`,
            },
          ],
        ],
      })
    ).toContain(`href="/new-order"`)
  })
})

describe("component link fixers", () => {
  it.each([
    {
      plugin: prerequisitesLinkFixerPlugin,
      content: `<Prerequisites items={[{ text: "Order", link: "../order/page.mdx#a" }]} />`,
    },
    {
      plugin: workflowDiagramLinkFixerPlugin,
      content: `<WorkflowDiagram workflow={{ name: "createOrder", steps: [{ link: "../order/page.mdx#a" }] }} />`,
    },
    {
      plugin: typeListLinkFixerPlugin,
      content: `<TypeList types={[{ name: "order", children: [{ type: "../order/page.mdx#a" }] }]} />`,
    },
    {
      plugin: enterpriseNoticeLinkFixerPlugin,
      content: `<EnterpriseNotice featureFlagHref="../order/page.mdx#a" />`,
    },
  ])("fixes the links of $content", async ({ plugin, content }) => {
    const output = await compileMdx(content, {
      cwd: project.root,
      page: "app/recipes/page.mdx",
      rehypePlugins: [[plugin, { checkLinksType: "value" }]],
    })
    expect(output).toContain(`"/new-order#a"`)
  })

  it("fixes all Markdown links in a value by default", async () => {
    const output = await compileMdx(
      `<TypeList types={[{ description: "See [Order](../order/page.mdx), [Cart](../cart/page.mdx#a), and [Medusa](https://medusajs.com)" }]} />`,
      {
        cwd: project.root,
        page: "app/recipes/page.mdx",
        rehypePlugins: [typeListLinkFixerPlugin],
      }
    )
    expect(output).toContain(
      `"See [Order](/new-order), [Cart](/cart#a), and [Medusa](https://medusajs.com)"`
    )
  })
})
