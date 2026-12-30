// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import type { Sidebar } from "types"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { getCleanMd } from "../get-clean-md.js"

const clean = async (
  content: string,
  parserOptions?: Record<string, unknown>
) =>
  (await getCleanMd({ file: content, type: "content", parserOptions })).trim()

describe("links", () => {
  it("parses Card", async () => {
    expect(
      await clean(`<Card title="Cart" text="Manage carts" href="/cart" />`)
    ).toBe("[Cart](/cart): Manage carts")
  })

  it("parses CardList and skips items without a link", async () => {
    expect(
      await clean(
        `<CardList items={[{ title: "Cart", href: "/cart", text: "Manage carts" }, { title: "Order", href: "/order" }, { title: "No link" }]} />`
      )
    ).toBe("- [Cart](/cart): Manage carts\n- [Order](/order)")
  })

  it("parses SplitList", async () => {
    expect(
      await clean(
        `<SplitList items={[{ title: "Cart", link: "/cart", description: "Manage" }, { title: "Order", link: "/order" }]} />`
      )
    ).toBe("- [Cart: Manage](/cart)\n- [Order](/order)")
  })

  it("parses Prerequisites", async () => {
    expect(
      await clean(
        `<Prerequisites items={[{ text: "Install", link: "/install" }]} />`
      )
    ).toBe("### Prerequisites\n\n- [Install](/install)")
  })

  it("parses SourceCodeLink", async () => {
    expect(await clean(`<SourceCodeLink link="https://a.com" />`)).toBe(
      "[Source code](https://a.com)"
    )
  })
})

describe("content", () => {
  it("parses CodeTabs", async () => {
    expect(
      await clean(
        [
          "<CodeTabs>",
          `<CodeTab label="JS SDK" value="sdk">`,
          "",
          "```ts",
          "sdk()",
          "```",
          "",
          "</CodeTab>",
          `<CodeTab label="Empty" value="empty">`,
          "",
          "</CodeTab>",
          "</CodeTabs>",
        ].join("\n")
      )
    ).toBe("### JS SDK\n\n```ts\nsdk()\n```")
  })

  it("parses Details and the components in it", async () => {
    expect(
      await clean(
        `<Details summaryContent="More">\n\n<Note>\n\nContent\n\n</Note>\n\n</Details>`
      )
    ).toBe("### More\n\nContent")
    expect(await clean("<Details>\n\nContent\n\n</Details>")).toBe("Content")
  })

  it("parses Tabs", async () => {
    expect(
      await clean(`<Tabs defaultValue="a">
  <TabsList>
    <TabsTrigger value="a">First</TabsTrigger>
    <TabsTrigger value="b">Second</TabsTrigger>
  </TabsList>
  <TabsContentWrapper>
    <TabsContent value="a">

Content A

    </TabsContent>
    <TabsContent value="b">

Content B

    </TabsContent>
  </TabsContentWrapper>
</Tabs>`)
    ).toBe("### First\n\nContent A\n\n### Second\n\nContent B")
  })

  it("parses each tab's own content with more than two tabs", async () => {
    const values = ["a", "b", "c"]
    expect(
      await clean(
        [
          "<Tabs>",
          "  <TabsList>",
          ...values.map(
            (value) =>
              `    <TabsTriggerVertical value="${value}">Tab ${value}</TabsTriggerVertical>`
          ),
          "  </TabsList>",
          "  <TabsContentWrapper>",
          ...values.map(
            (value) =>
              `<TabsContent value="${value}">\n\nContent ${value}\n\n</TabsContent>`
          ),
          "  </TabsContentWrapper>",
          "</Tabs>",
        ].join("\n")
      )
    ).toBe(
      values.map((value) => `### Tab ${value}\n\nContent ${value}`).join("\n\n")
    )
  })

  it("keeps the content of other tabs when a tab has no content", async () => {
    expect(
      await clean(`<Tabs>
  <TabsList>
    <TabsTrigger value="a">First</TabsTrigger>
    <TabsTrigger value="b">Second</TabsTrigger>
    <TabsTrigger value="c">Third</TabsTrigger>
  </TabsList>
  <TabsContentWrapper>
    <TabsContent value="c">

Content C

    </TabsContent>
    <TabsContent value="a">

Content A

    </TabsContent>
  </TabsContentWrapper>
</Tabs>`)
    ).toBe("### First\n\nContent A\n\n### Second\n\n### Third\n\nContent C")
  })

  it("parses PackageInstall", async () => {
    expect(await clean(`<PackageInstall packageName="@medusajs/ui" />`)).toBe(
      "```bash\nnpm install @medusajs/ui\n```"
    )
  })

  it("parses EventHeader", async () => {
    expect(
      await clean(
        `<EventHeader headerLvl="3" headerProps={{ id: "a", children: "Cart Created" }} />`
      )
    ).toBe("### Cart Created")
  })
})

describe("types and workflows", () => {
  it("parses nested types in TypeList", async () => {
    expect(
      await clean(
        `<TypeList types={[{ name: "data", type: "object", description: "The data", children: [{ name: "id", type: "string" }] }, { name: "invalid" }]} />`
      )
    ).toBe("- data: (object) The data\n\n  - id: (string)")
  })

  it("parses nested steps in WorkflowDiagram", async () => {
    expect(
      await clean(
        `<WorkflowDiagram workflow={{ name: "createCart", steps: [{ name: "first", description: "First step", link: "/first" }, { type: "when", name: "condition", description: "If true", steps: [{ name: "second", description: "Second step" }] }] }} />`
      )
    ).toBe(
      "- [first](/first): First step\n- [condition](#condition): If true\n\n  - [second](#second): Second step"
    )
  })
})

describe("UI components", () => {
  let dir: string

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "parsers-"))
    mkdirSync(path.join(dir, "Button"))
    writeFileSync(path.join(dir, "button-demo.tsx"), "<Button />")
    writeFileSync(
      path.join(dir, "Button", "Button.json"),
      JSON.stringify({
        description: "A button",
        props: {
          size: {
            type: { name: "string" },
            description: "The size",
            defaultValue: { value: "base" },
          },
          asChild: { tsType: { name: "boolean" } },
        },
      })
    )
    writeFileSync(path.join(dir, "Button", "Button.Icon.json"), "{}")
  })

  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  it("parses ComponentExample", async () => {
    expect(
      await clean(`<ComponentExample name="button-demo" />`, {
        ComponentExample: { examplesBasePath: dir },
      })
    ).toBe("```tsx\n<Button />\n```")
  })

  it("parses ComponentReference", async () => {
    const parserOptions = { ComponentReference: { specsPath: dir } }
    expect(
      await clean(
        `<ComponentReference mainComponent="Button" />`,
        parserOptions
      )
    ).toBe(
      "### Button Props\n\nA button\n\n- size: (string) The size Default: base\n- asChild: (boolean)"
    )
    expect(
      await clean(
        `<ComponentReference mainComponent="Button" componentsToShow={["Button.Icon", "Button.Missing"]} />`,
        parserOptions
      )
    ).toBe("### Button.Icon Props")
  })

  it("parses IconSearch", async () => {
    expect(
      await clean("<IconSearch />", {
        IconSearch: { iconNames: ["Bolt", "User"] },
      })
    ).toBe("- Bolt\n- User")
  })

  it("parses HookValues", async () => {
    expect(
      await clean(`<HookValues hook="usePrompt" />`, {
        HookValues: {
          hooksData: {
            usePrompt: [
              {
                value: "dialog",
                type: { type: "function" },
                description: "Opens it",
              },
            ],
          },
        },
      })
    ).toBe("- dialog: (function) Opens it")
  })

  it("parses Colors", async () => {
    const md = await clean("<Colors />", {
      Colors: { colors: { Background: { "bg-base": "#fff" } } },
    })
    expect(md).toContain("### Background")
    expect(md).toContain("- bg-base: #fff")
  })
})

describe("ChildDocs", () => {
  const sidebar: Sidebar.Sidebar = {
    sidebar_id: "modules",
    title: "Modules",
    items: [
      {
        type: "link",
        title: "Overview",
        path: "/overview",
        description: "Start here",
      },
      { type: "separator" },
      {
        type: "category",
        title: "Cart",
        description: "Cart docs",
        children: [
          { type: "link", title: "Concepts", path: "/cart/concepts" },
          {
            type: "sub-category",
            title: "Guides",
            children: [
              { type: "link", title: "Extend", path: "/cart/extend" },
              {
                type: "link",
                title: "Hidden",
                path: "/hidden",
                hideFromChildItems: true,
              },
            ],
          },
        ],
      },
    ],
  }
  const parse = (props = "", options = {}) =>
    clean(`<ChildDocs ${props} />`, { ChildDocs: { sidebar, ...options } })

  it("lists all the sidebar's items", async () => {
    expect(await parse()).toBe(
      [
        "[Overview](/overview): Start here",
        "## Cart",
        "Cart docs",
        "- [Concepts](/cart/concepts)",
        "### Guides",
        "- [Extend](/cart/extend)",
      ].join("\n\n")
    )
  })

  it("lists only the top level using the first link of categories", async () => {
    expect(await parse("onlyTopLevel={true}")).toBe(
      "- [Overview](/overview): Start here\n- [Cart](/cart/concepts): Cart docs"
    )
  })

  it("shows or hides items by path or title", async () => {
    expect(await parse(`showItems={["/overview"]}`)).toBe(
      "[Overview](/overview): Start here"
    )
    expect(await parse(`hideItems={["/overview", "Guides"]}`)).toBe(
      "## Cart\n\nCart docs\n\n- [Concepts](/cart/concepts)"
    )
  })

  it("applies the title options", async () => {
    const md = await parse(`titleLevel={3} hideDescription`)
    expect(md).toContain("### Cart\n\n- [Concepts]")
    expect(md).toContain("#### Guides")
    expect(await parse("hideTitle")).not.toContain("#")
  })

  it("limits the levels", async () => {
    expect(await parse("endChildLevel={1}")).not.toContain("/cart/extend")
  })

  it("lists the children of the active item", async () => {
    const itemSidebar = {
      ...sidebar,
      items: [
        {
          type: "link",
          title: "Cart",
          path: "/cart",
          children: [{ type: "link", title: "Extend", path: "/cart/extend" }],
        },
      ],
    }
    expect(
      await parse(`type="item"`, {
        sidebar: itemSidebar,
        activePath: "/cart/",
      })
    ).toBe("[Extend](/cart/extend)")
  })

  it("is removed without a sidebar", async () => {
    expect(await parse("", { sidebar: undefined })).toBe("")
  })
})

describe("other components", () => {
  it("removes unknown components", async () => {
    expect(await clean("Before\n\n<Unknown>\n\nInside\n\n</Unknown>")).toBe(
      "Before"
    )
  })
})
