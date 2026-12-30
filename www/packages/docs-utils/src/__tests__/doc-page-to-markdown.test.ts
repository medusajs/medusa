import type { DocBlock } from "types"
import { describe, expect, it } from "vitest"
import { docPageToMarkdown } from "../doc-page-to-markdown.js"

const render = (blocks: unknown[], options = {}) =>
  docPageToMarkdown(
    {
      slug: "/references/cart",
      title: "Cart",
      frontmatter: {},
      toc: [],
      blocks: blocks as DocBlock[],
    },
    options
  )

const renderBlock = (block: unknown) =>
  render([block]).replace(/^# Cart(\n\n)?/, "")

describe("docPageToMarkdown", () => {
  it("joins the title and blocks and skips empty blocks", () => {
    expect(
      render([
        { kind: "markdown", html: " First " },
        { kind: "badges", badges: [] },
        { kind: "unknown" },
        { kind: "markdown", html: "Second" },
      ])
    ).toBe("# Cart\n\nFirst\n\nSecond")
  })

  it("decodes entities only once", () => {
    expect(
      renderBlock({
        kind: "markdown",
        html: "Record&#60;string, &#123;&#125;&#62; &quot;a&quot; &#39;b&#39; &amp;lt;",
      })
    ).toBe(`Record<string, {}> "a" 'b' &lt;`)
  })

  it.each(["https://docs.medusajs.com", "https://docs.medusajs.com/"])(
    "makes only root-relative links absolute with the base URL %s",
    (baseUrl) => {
      const html = "[a](/a) [b](#b) [c](//c.com) [d](https://d.com)"
      expect(render([{ kind: "markdown", html }], { baseUrl })).toBe(
        "# Cart\n\n[a](https://docs.medusajs.com/a) [b](#b) [c](//c.com) [d](https://d.com)"
      )
    }
  )

  it.each([
    [1, "## Title"],
    [3, "### Title"],
    [9, "###### Title"],
  ])("renders a heading of level %i", (level, expected) => {
    expect(renderBlock({ kind: "heading", level, text: "Title" })).toBe(
      expected
    )
  })

  it("renders nested types", () => {
    expect(
      renderBlock({
        kind: "typeList",
        sectionTitle: "Parameters",
        types: [
          {
            name: "data",
            type: "`object`",
            description: "The data\nto create.",
            children: [
              {
                name: "id",
                type: "`string`",
                optional: true,
                defaultValue: '"1"',
                deprecated: { is_deprecated: true },
              },
            ],
          },
        ],
      })
    ).toBe(
      [
        "**Parameters**",
        "",
        "- `data`: `object` — The data to create.",
        '  - `id`: `string` (optional, default: "1", deprecated)',
      ].join("\n")
    )
  })

  it("renders code tabs", () => {
    expect(
      renderBlock({
        kind: "codeTabs",
        tabs: [
          { label: "JS SDK", language: "ts", code: "sdk()", title: "a.ts" },
          { label: "cURL", language: "bash", code: "curl" },
        ],
      })
    ).toBe(
      '**JS SDK**\n\n```ts title="a.ts"\nsdk()\n```\n\n**cURL**\n\n```bash\ncurl\n```'
    )
  })

  it("renders workflow steps", () => {
    expect(
      renderBlock({
        kind: "workflowDiagram",
        workflow: {
          name: "createCart",
          steps: [
            {
              type: "step",
              name: "first",
              description: "First\nstep.",
              link: "#first",
              depth: 1,
            },
            {
              type: "when",
              condition: "a > b",
              depth: 1,
              steps: [{ type: "step", name: "second", depth: 2 }],
            },
          ],
        },
      })
    ).toBe(
      "- [first](#first): First step.\n- **when** (when: a > b)\n  - second"
    )
  })

  it.each([
    [{ title: "Custom", variant: "warning" }, "Custom"],
    [{ variant: "warning" }, "Warning"],
    [{}, "Note"],
  ])("renders a note with %j", (props, title) => {
    expect(renderBlock({ kind: "note", html: "a\nb", ...props })).toBe(
      `> **${title}**\n>\n> a\n> b`
    )
  })

  it("renders links", () => {
    expect(renderBlock({ kind: "sourceCodeLink", link: "https://a.com" })).toBe(
      "[View source code](https://a.com)"
    )
    expect(
      renderBlock({
        kind: "linkList",
        items: [
          { title: "a", href: "/a", description: "Item\na" },
          { title: "b", href: "/b" },
        ],
      })
    ).toBe("- [a](/a) — Item a\n- [b](/b)")
  })

  it("renders an enterprise notice", () => {
    expect(renderBlock({ kind: "enterpriseNotice" })).toBe(
      "This feature requires an enterprise license."
    )
    expect(
      renderBlock({
        kind: "enterpriseNotice",
        featureName: "module",
        featureFlag: "audit",
        beta: true,
      })
    ).toBe(
      "This module requires an enterprise license. You must also enable its feature flag: `audit`. This module is in beta. Its API and behavior may change in future releases."
    )
  })

  it("renders a table", () => {
    expect(
      renderBlock({ kind: "table", headers: ["a", "b"], rows: [["1", "2"]] })
    ).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |")
  })

  it("renders workflow events", () => {
    expect(
      renderBlock({
        kind: "workflowEvents",
        events: [
          {
            name: "cart.created",
            description: "Emitted\nonce.",
            payload: "{\n  id\n}",
            deprecated: true,
            since: "2.1.0",
          },
          { name: "cart.updated" },
        ],
      })
    ).toBe(
      "- `cart.created` (deprecated, since v2.1.0): Emitted once.\n\n  ```ts\n  {\n    id\n  }\n  ```\n- `cart.updated`"
    )
  })

  it("renders an events listing", () => {
    const events = [
      {
        id: "cartcreated",
        name: "cart.created",
        description: "Emitted\nonce.",
        payload: "The payload",
        workflows: [{ name: "createCart", href: "/createCart" }],
      },
    ]
    const md = renderBlock({
      kind: "eventsListing",
      categories: [{ title: "Cart", events }],
    })
    expect(md).not.toContain("## Cart Events")
    expect(md).toContain("| [`cart.created`](#cartcreated) | Emitted once. |")
    expect(md).toContain("#### Payload\n\nThe payload")
    expect(md).toContain("- [createCart](/createCart)")

    expect(
      renderBlock({
        kind: "eventsListing",
        categories: [
          { title: "Cart", events },
          { title: "Order", events: [] },
        ],
      })
    ).toMatch(/^## Cart Events[\s\S]*\n\n---\n\n## Order Events/)
  })
})
