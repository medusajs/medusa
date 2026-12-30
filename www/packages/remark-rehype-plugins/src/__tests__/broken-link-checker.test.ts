import path from "path"
import { fileURLToPath } from "url"
import type { UnistTree } from "types"
import { VFile } from "vfile"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { brokenLinkCheckerPlugin } from "../broken-link-checker.js"
import { compileMdx, createProject } from "./utils.js"

const cwd = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "__fixtures__"
)

const checkLink = async (href: string) => {
  const tree = {
    type: "root",
    children: [
      { type: "element", tagName: "a", properties: { href }, children: [] },
    ],
  } as unknown as UnistTree
  const file = new VFile({
    cwd,
    path: path.join(cwd, "app", "recipes", "page.mdx"),
  })

  await brokenLinkCheckerPlugin({ crossProjects: {} })(tree, file, () => {})
}

describe("brokenLinkCheckerPlugin", () => {
  it.each(["../customer/", "../customer", "./customer", "../customer/#a"])(
    "rejects the relative link %s without page.mdx",
    async (href) => {
      await expect(checkLink(href)).rejects.toThrow(
        "Relative links must end with page.mdx"
      )
    }
  )

  it.each([
    "../customer/page.mdx",
    "../customer/page.mdx#section",
    "/customer",
    "#section",
    "..",
    "https://medusajs.com",
  ])("accepts %s", async (href) => {
    await expect(checkLink(href)).resolves.toBeUndefined()
  })

  it("rejects a page.mdx link to a missing page", async () => {
    await expect(checkLink("../missing/page.mdx")).rejects.toThrow(
      "Broken link found!"
    )
  })
})

describe("cross-project and component links", () => {
  let project: ReturnType<typeof createProject>

  beforeAll(() => {
    const slugs = JSON.stringify([
      { origSlug: "/app/order", newSlug: "/new-order", filePath: "" },
      { origSlug: "/app/deleted", newSlug: "/new-deleted", filePath: "" },
    ])
    project = createProject({
      "book/app/cart/page.mdx": "",
      "book/app/order/page.mdx": "",
      "book/generated/slug-changes.mjs": `export const slugChanges = ${slugs}`,
      "resources/app/cart/page.mdx": "",
      "resources/app/order/page.mdx": "",
      "resources/references/createCart/page.json": "{}",
      "resources/generated/slug-changes.mjs": `export const slugChanges = ${slugs}`,
    })
  })

  afterAll(() => {
    project.cleanup()
  })

  const check = async (content: string) =>
    compileMdx(content, {
      cwd: path.join(project.root, "book"),
      page: "app/recipes/page.mdx",
      rehypePlugins: [
        [
          brokenLinkCheckerPlugin,
          {
            hasGeneratedSlugs: true,
            crossProjects: {
              resources: {
                projectPath: path.join(project.root, "resources"),
                hasGeneratedSlugs: true,
              },
              ui: { projectPath: path.join(project.root, "ui") },
              api: { projectPath: "", skipSlugValidation: true },
            },
          },
        ],
      ],
    })

  it.each([
    "/new-order",
    "!resources!/cart#section",
    "!resources!/new-order",
    "!resources!/references/createCart",
    "!api!/store",
  ])("accepts %s", async (link) => {
    await expect(check(`[Link](${link})`)).resolves.toBeDefined()
  })

  it.each([
    ["/missing", "Broken link found!"],
    ["/new-deleted", "Broken link found!"],
    ["!resources!/missing", "Broken link found!"],
    ["!resources!/new-deleted", "Broken link found!"],
    ["!resources!cart", "Cross project paths must start with a slash"],
    ["!ui!/missing", "Broken link found!"],
    ["!unknown!/cart", "Unknown project area: unknown"],
  ])("rejects %s", async (link, message) => {
    await expect(check(`[Link](${link})`)).rejects.toThrow(message)
  })

  it.each([
    (link: string) => `<Card href="${link}" />`,
    (link: string) => `<CardList items={[{ href: "${link}" }]} />`,
    (link: string) => `<Prerequisites items={[{ link: "${link}" }]} />`,
    (link: string) =>
      `<WorkflowDiagram workflow={{ steps: [{ link: "${link}" }] }} />`,
    (link: string) =>
      `<TypeList types={[{ description: "See [a](!resources!/cart) and [b](${link})." }]} />`,
  ])("checks the links of components using %s", async (getContent) => {
    await expect(check(getContent("!resources!/cart"))).resolves.toBeDefined()
    await expect(check(getContent("!resources!/missing"))).rejects.toThrow(
      "Broken link found!"
    )
  })
})
