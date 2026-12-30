import type { Sidebar } from "types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("tags", () => ({
  getTagItems: () => [
    { title: "Cart Guide", path: "https://docs.medusajs.com/cart-guide" },
    { title: "Extend Cart", path: "https://docs.medusajs.com/extend-cart" },
  ],
}))

import {
  generateSidebar,
  generateSplitSidebars,
  getSidebarItemLink,
} from "../index.js"
import { createProject, Project } from "./project.js"

const createReference = (title: string, frontmatter = {}) =>
  JSON.stringify({ title, frontmatter, blocks: [] })

const functionsPath = "references/core_flows/Cart"

let project: Project

beforeEach(() => {
  project = createProject({
    "app/recipes/page.mdx":
      "---\nsidebar_label: All Recipes\n---\n\n# Recipes\n",
    "app/recipes/b2b/page.mdx": "---\nsidebar_position: 2\n---\n\n# B2B\n",
    "app/recipes/marketplace/page.mdx":
      "---\nslug: /marketplace\nsidebar_position: 1\nsidebar_description: Sell\n---\n\n# Marketplace\n",
    "app/recipes/hidden/page.mdx":
      "---\nsidebar_autogenerate_exclude: true\n---\n\n# Hidden\n",
    [`${functionsPath}/Workflows_Cart/functions/createCartWorkflow/page.json`]:
      createReference("createCartWorkflow", {
        slug: "/references/createCartWorkflow",
      }),
    [`${functionsPath}/Steps_Cart/functions/createCartsStep/page.json`]:
      createReference("createCartsStep", { sidebar_label: "createCarts" }),
    "references/core_flows/types/page.json": createReference("types"),
  })
})

afterEach(() => {
  project.cleanup()
})

const generate = async (
  items: Sidebar.RawSidebarItem[],
  options = {},
  sidebar = {}
) => {
  const result = (await generateSidebar(
    [{ sidebar_id: "test", title: "Test", items, ...sidebar }],
    { writeToFile: false, ...options }
  )) as Sidebar.RawSidebar[]
  return result[0].items
}

describe("getSidebarItemLink", () => {
  it("falls back to the file's path and title", async () => {
    expect(
      await getSidebarItemLink({
        filePath: project.resolve("app/recipes/b2b/page.mdx"),
        basePath: project.resolve("app"),
        fileBasename: "page.mdx",
      })
    ).toMatchObject({ path: "/recipes/b2b", title: "B2B", sidebar_position: 2 })
  })

  it("supports invalid references", async () => {
    expect(
      await getSidebarItemLink({
        filePath: project.resolve("references/missing/page.json"),
        basePath: project.root,
        fileBasename: "page.json",
      })
    ).toMatchObject({ path: "/references/missing", title: "" })
  })
})

describe("generateSidebar", () => {
  it("generates items from a directory", async () => {
    expect(
      await generate([
        {
          type: "category",
          title: "Recipes",
          autogenerate_path: "/recipes",
        },
      ])
    ).toMatchObject([
      {
        title: "Recipes",
        loaded: true,
        children: [
          {
            title: "All Recipes",
            path: "/recipes",
            children: [
              {
                title: "Marketplace",
                path: "/marketplace",
                description: "Sell",
              },
              { title: "B2B", path: "/recipes/b2b" },
            ],
          },
        ],
      },
    ])
  })

  it("generates items from tags without repeating existing items", async () => {
    const [category] = await generate([
      {
        type: "category",
        title: "Cart",
        autogenerate_tags: "cart",
        autogenerate_as_ref: true,
        children: [{ type: "link", title: "Extend", path: "/extend-cart" }],
      },
    ])
    expect(category).toMatchObject({
      children: [
        { type: "link", title: "Extend" },
        { type: "ref", title: "Cart Guide" },
      ],
    })
    expect((category as Sidebar.SidebarItemCategory).children).toHaveLength(2)
  })

  it("generates items of the workflows reference", async () => {
    expect(
      await generate([], {}, { custom_autogenerate: "core-flows" })
    ).toMatchObject([
      { title: "Overview" },
      { type: "separator" },
      {
        title: "Cart",
        children: [
          {
            title: "Workflows",
            children: [
              {
                title: "createCartWorkflow",
                path: "/references/createCartWorkflow",
              },
            ],
          },
          { title: "Steps", children: [{ title: "createCarts" }] },
        ],
      },
    ])
  })

  it("removes empty categories and sorts and numbers items", async () => {
    expect(
      await generate(
        [
          { type: "category", title: "Empty" },
          {
            type: "category",
            title: "Cart",
            sort_sidebar: "alphabetize",
            children: [
              { type: "link", title: "b", path: "/b" },
              { type: "link", title: "a", path: "/a" },
            ],
          },
        ],
        { addNumbering: true }
      )
    ).toMatchObject([
      {
        title: "1. Cart",
        children: [
          { title: "a", number: "1.1." },
          { title: "b", number: "1.2." },
        ],
      },
    ])
  })

  it.each([
    [{ title: "a" }, "doesn't have a type"],
    [{ type: "sidebar", title: "a" }, "doesn't have a sidebar_id"],
    [{ type: "link", title: "a" }, "doesn't have a path"],
  ])("rejects the invalid item %j", async (item, message) => {
    await expect(
      generate([item as unknown as Sidebar.RawSidebarItem])
    ).rejects.toThrow(message)
  })

  it("writes the sidebars to a file", async () => {
    await generateSidebar([
      {
        sidebar_id: "test",
        title: "Test",
        items: [{ type: "link", title: "a", path: "/a" }],
      },
    ])
    const content = project.read("generated/sidebar.mjs")
    expect(
      JSON.parse(content.replace("export const generatedSidebars = ", ""))
    ).toMatchObject([{ sidebar_id: "test", items: [{ path: "/a" }] }])
  })
})

describe("generateSplitSidebars", () => {
  it("writes each sidebar to its own file", async () => {
    const items: Sidebar.RawSidebarItem[] = [
      { type: "link", title: "a", path: "/a" },
    ]
    await generateSplitSidebars({
      sidebars: [
        { sidebar_id: "js-sdk", title: "JS SDK", items },
        { sidebar_id: "tools", title: "Tools", items },
      ],
    })
    expect(project.exists("generated/generated-tools-sidebar.mjs")).toBe(true)
    const [, sidebar] = project
      .read("generated/generated-js-sdk-sidebar.mjs")
      .match(/^const \w+ = ([\s\S]+)\n\nexport default \w+$/)!
    expect(JSON.parse(sidebar)).toMatchObject({
      sidebar_id: "js-sdk",
      items: [{ path: "/a", loaded: true }],
    })
  })
})
