import { DeclarationReflection, ReflectionKind } from "typedoc"
import { describe, expect, it } from "vitest"
import { getBlocks, getSection, renderReferences } from "./render.js"

const CART = `
/** A cart. */
export interface Cart {
  /**
   * The cart's items.
   * @since 2.1.0
   * @deprecated Use lines.
   */
  items?: Item[]
  /** The cart's ID. */
  id: string
}

/** An item. */
export interface Item {
  /** The item's title. */
  title: string
}
`

const allowFunctions = {
  allowedProjectDocuments: { cart: { [ReflectionKind.Function]: true } },
}

const renderFunction = async (
  source: string,
  options: Partial<Parameters<typeof renderReferences>[0]> = {}
) =>
  renderReferences({
    files: { "cart.ts": `${CART}${source}`, "other.ts": "export const a = 1" },
    entryPoints: ["cart.ts", "other.ts"],
    options: allowFunctions,
    ...options,
  }).then(({ getPage }) => getPage("cart/functions/cart.run/page.json"))

describe("index and namespace pages", () => {
  it("links to the members that have their own page", async () => {
    const { getPage } = await renderReferences({
      files: { "index.ts": `${CART}export enum Status { Active = "active" }` },
      options: { indexTitle: "Medusa References" },
    })
    const page = getPage("_index.json")

    expect(page.title).toBe("Medusa References")
    expect(page.toc).toEqual([
      { title: "Enumerations", id: "enumerations", level: 2 },
      { title: "Interfaces", id: "interfaces", level: 2 },
    ])
    expect(getSection(page, "interfaces")).toEqual([
      {
        kind: "linkList",
        items: [
          { title: "Cart", href: "/references/interfaces/Cart" },
          { title: "Item", href: "/references/interfaces/Item" },
        ],
      },
    ])
  })

  it("renames, hides, and removes groups", async () => {
    const files = {
      "index.ts": `${CART}export enum Status { Active = "active" }`,
    }
    const renamed = await renderReferences({
      files,
      formatting: {
        _index: {
          reflectionGroups: { Enumerations: false },
          reflectionGroupRename: { Interfaces: "Types" },
        },
      },
    })
    const withoutHeaders = await renderReferences({
      files,
      formatting: { _index: { hideTocHeaders: true } },
    })

    expect(renamed.getPage("_index.json").toc.map(({ id }) => id)).toEqual([
      "types",
    ])
    expect(withoutHeaders.getPage("_index.json").toc).toEqual([])
  })

  it("groups links by category", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `
/** @category Sales */
export interface Order { id: string }
/** @category Catalog */
export interface Product { id: string }
`,
      },
      options: { categorizeByGroup: true },
    })

    expect(getPage("_index.json").toc.map(({ title }) => title)).toEqual([
      "Catalog Interfaces",
      "Sales Interfaces",
    ])
  })
})

describe("container pages", () => {
  it("lists properties with their nested properties", async () => {
    const { getPage } = await renderReferences({ files: { "index.ts": CART } })
    const page = getPage("interfaces/Cart/page.json")

    expect(page).toMatchObject({
      slug: "/references/interfaces/Cart",
      title: "Cart",
      frontmatter: {},
      toc: [{ title: "Properties", id: "properties", level: 2 }],
    })
    expect(page.blocks[0]).toEqual({ kind: "markdown", html: "A cart." })
    expect(getSection(page, "properties")).toEqual([
      {
        kind: "typeList",
        sectionTitle: "Cart",
        types: [
          expect.objectContaining({
            name: "id",
            type: "`string`",
            description: "The cart's ID.",
            optional: false,
          }),
          expect.objectContaining({
            name: "items",
            type: "[Item](/references/interfaces/Item)[]",
            optional: true,
            since: "2.1.0",
            deprecated: { is_deprecated: true, description: "Use lines." },
            children: [
              expect.objectContaining({
                name: "title",
                description: "The item's title.",
              }),
            ],
          }),
        ],
      },
    ])
  })

  it("expands properties when enabled", async () => {
    const { getPage } = await renderReferences({
      files: { "index.ts": CART },
      formatting: { "^interfaces/": { expandProperties: true } },
    })
    const page = getPage("interfaces/Cart/page.json")

    expect(page.toc.map(({ id, level }) => [id, level])).toEqual([
      ["properties", 2],
      ["id", 3],
      ["items", 3],
    ])
    expect(getSection(page, "items")).toEqual([
      { kind: "badges", badges: [{ variant: "neutral", label: "optional" }] },
      { kind: "markdown", html: expect.stringContaining("**items**") },
      { kind: "markdown", html: "The cart's items." },
      {
        kind: "note",
        variant: "note",
        title: "Deprecated",
        html: "Use lines.",
      },
      {
        kind: "note",
        variant: "note",
        html: expect.stringContaining("Medusa v2.1.0"),
      },
    ])
  })

  it("shows enum members with their values", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `export enum Status {
  /** It's active. */
  Active = "active"
}`,
      },
    })

    expect(getSection(getPage("enums/Status/page.json"), "active")).toEqual([
      { kind: "markdown", html: `**Active** = \`"active"\`` },
      { kind: "markdown", html: "It's active." },
    ])
  })

  it("shows the methods, accessors, and constructor of classes", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `
/** The service. */
export class Service {
  /** Create the service. */
  constructor(name: string) {}
  /** The total. */
  get total(): number { return 1 }
  /** Delete it. */
  delete(id: string): void {}
}`,
      },
    })
    const page = getPage("classes/Service/page.json")

    // The group's heading is hidden for a single constructor
    expect(page.toc.map(({ id, level }) => [id, level])).toEqual([
      ["constructor", 2],
      ["constructor-parameters", 3],
      ["accessors", 2],
      ["total", 3],
      ["total-returns", 4],
      ["methods", 2],
      ["delete", 3],
      ["delete-parameters", 4],
    ])
  })

  it("adds the members of implemented types and sorts members", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `
export interface IService {
  /** Archive it. */
  archive?(): string
  delete(): string
}
export class Service implements IService {
  /** Restore it. */
  restore(): string { return "" }
  /** Delete it. */
  delete(): string { return "" }
}`,
      },
      formatting: {
        "^classes/": { sortMembers: true, expandMembers: true },
      },
      // Typedoc sets the first child as the group's owner, unless the project is
      // restored from JSON as done for the references.
      prepare: (project) => {
        const service = project.getChildByName(
          "Service"
        ) as DeclarationReflection
        service.groups?.forEach((group) =>
          Object.assign(group, { owningReflection: service })
        )
      },
    })

    expect(
      getPage("classes/Service/page.json")
        .toc.filter(({ level }) => level === 2)
        .map(({ title }) => title)
    ).toEqual(["constructor", "archive", "delete", "restore"])
  })

  it("shows type parameters", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `
/**
 * A list.
 * @typeParam TItem - The items' type.
 */
export interface List<TItem> { items: TItem[] }`,
      },
    })

    expect(
      getSection(getPage("interfaces/List/page.json"), "type-parameters")
    ).toEqual([
      {
        kind: "typeList",
        sectionTitle: "List",
        types: [
          expect.objectContaining({
            name: "TItem",
            description: "The items' type.",
            optional: true,
          }),
        ],
      },
    ])
  })
})

describe("function pages", () => {
  it("shows the comment, example, parameters, and returned data", async () => {
    const page = await renderFunction(`
/**
 * Run it for a {@link Cart}.
 * @param cart - The cart to use.
 * @returns The created item.
 * @since 2.0.0
 * @example
 * \`\`\`bash
 * # install it
 * npm install
 * \`\`\`
 */
export function run(cart: Cart, count = 1): Promise<Item> {
  return null as any
}`)

    expect(page.toc.map(({ id }) => id)).toEqual([
      "example",
      "run-parameters",
      "run-returns",
    ])
    expect(page.blocks.slice(0, 2)).toEqual([
      {
        kind: "markdown",
        html: "Run it for a [Cart](/references/cart/interfaces/cart.Cart).",
      },
      {
        kind: "note",
        variant: "note",
        html: expect.stringContaining("Medusa v2.0.0"),
      },
    ])
    expect(getSection(page, "example")).toEqual([
      { kind: "markdown", html: "```bash\n# install it\nnpm install\n```" },
    ])
    expect(getSection(page, "run-parameters")).toMatchObject([
      {
        sectionTitle: "run",
        types: [
          {
            name: "cart",
            description: "The cart to use.",
            children: [{ name: "id" }, { name: "items" }],
          },
          { name: "count", defaultValue: "1" },
        ],
      },
    ])
    expect(getSection(page, "run-returns")).toMatchObject([
      {
        types: [
          {
            name: "Promise",
            type: "Promise&#60;[Item](/references/cart/interfaces/cart.Item)&#62;",
            description: "The created item.",
            children: [{ name: "title" }],
          },
        ],
      },
    ])
  })

  it("doesn't show returned data for void functions", async () => {
    const page = await renderFunction(`export function run(): void {}`)

    expect(page.blocks).toEqual([])
  })

  it("shows titles for overloads as inline code", async () => {
    const page = await renderFunction(`
export function run<T, K>(cart: Cart, ...ids: string[]): Promise<Item[]>
export function run(id?: string): void
export function run(cart: any): any {}`)

    expect(getBlocks(page, "markdown").map(({ html }) => html.trim())).toEqual([
      "`run<T, K>(cart, ...ids): Promise<Item[]>`",
      "`run(id?): void`",
    ])
  })

  it("shows titles for overloads as headings with `expandMembers`", async () => {
    const page = await renderFunction(
      `
export function run<T>(cart: Cart): Item
export function run(id: string): string
export function run(cart: any): any {}`,
      { formatting: { "^cart/": { expandMembers: true } } }
    )

    expect(page.toc.map(({ title, level }) => [title, level])).toEqual([
      [
        "run&#60;T&#62;(cart): [Item](/references/cart/interfaces/cart.Item)",
        2,
      ],
      ["Type Parameters", 3],
      ["Parameters", 3],
      ["Returns", 3],
      ["run(id): string", 2],
      ["Parameters", 3],
      ["Returns", 3],
    ])
  })

  it("only shows the main signature", async () => {
    const page = await renderFunction(`
/** First. */
export function run(cart: Cart): void
/**
 * Second.
 * @mainSignature
 */
export function run(id: string): void
export function run(cart: any): any {}`)

    expect(getBlocks(page, "markdown")).toEqual([
      { kind: "markdown", html: "Second." },
    ])
  })

  it("hides disabled sections", async () => {
    const page = await renderFunction(
      `export function run<T>(id: string): string { return id }`,
      {
        formatting: {
          "*": {
            sections: {
              member_signature_title: false,
              member_signature_typeParameters: false,
              member_returns: false,
            },
          },
        },
      }
    )

    expect(page.toc.map(({ title }) => title)).toEqual(["Parameters"])
  })

  it("applies the formatting options matching the page's location", async () => {
    const page = await renderFunction(
      `
/**
 * Run it.
 * @tags cart
 */
export function run(): void {}`,
      {
        formatting: {
          "^cart/functions/.*/page\\.mdx": {
            frontmatterData: {
              slug: "/references/cart/{{alias}}",
              tags: ["server"],
            },
            reflectionTitle: { suffix: "- Cart Reference" },
            reflectionDescription:
              "Learn about `{{alias}}`.\n\n<Note>\n\nBe careful.\n\n</Note>",
            showSourceCodeLink: true,
          },
        },
      }
    )

    expect(page).toEqual({
      slug: "/references/cart/run",
      title: "run - Cart Reference",
      frontmatter: { slug: "/references/cart/run", tags: ["server", "cart"] },
      toc: [],
      blocks: [
        { kind: "markdown", html: "Learn about `run`." },
        { kind: "note", variant: "note", html: "Be careful." },
        { kind: "markdown", html: "Run it." },
        {
          kind: "sourceCodeLink",
          link: expect.stringMatching(/^https:\/\/github\.com\/cart\.ts#L\d+$/),
        },
      ],
    })
  })
})

describe("type and property pages", () => {
  it("lists the properties of type aliases", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `${CART}
/** The input. */
export type Input = {
  /** The cart. */
  cart: Cart
}`,
      },
    })

    expect(getPage("types/Input/page.json").blocks).toMatchObject([
      { kind: "markdown", html: "The input." },
      {
        kind: "typeList",
        types: [
          {
            name: "cart",
            type: "[Cart](/references/interfaces/Cart)",
            children: [{ name: "id" }, { name: "items" }],
          },
        ],
      },
    ])
  })

  it("expands the methods of an object property", async () => {
    const { getPage } = await renderReferences({
      files: {
        "index.ts": `
export class Store {
  /** Manage carts. */
  cart = {
    /**
     * Create a cart.
     * @param id - The ID.
     */
    create: (id: string): string => id,
    count: 1,
  }
}`,
        "other.ts": "export const a = 1",
      },
      entryPoints: ["index.ts", "other.ts"],
      options: {
        allowedProjectDocuments: {
          index: { [ReflectionKind.Property]: true },
        },
      },
      formatting: { "/properties/": { expandProperties: true } },
    })
    const page = getPage("index/Store/properties/index.Store.cart/page.json")

    expect(page.toc.map(({ id, level }) => [id, level])).toEqual([
      ["create", 2],
      ["create-parameters", 3],
      ["create-returns", 3],
    ])
    expect(getSection(page, "create")).toEqual([
      { kind: "markdown", html: "Create a cart." },
    ])
  })
})
