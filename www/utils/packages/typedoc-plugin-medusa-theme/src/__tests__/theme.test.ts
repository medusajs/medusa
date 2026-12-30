import {
  DeclarationReflection,
  ProjectReflection,
  ReflectionKind,
} from "typedoc"
import { getReflectionUrl } from "utils"
import { describe, expect, it } from "vitest"
import { MedusaRouter } from "../router.js"
import { render } from "./render.js"

const files = {
  "index.ts": `
/** A cart. */
export interface Cart {
  /** The cart's ID. */
  id: string
}

/** The cart's status. */
export enum Status {
  /** It's active. */
  Active = "active"
}

export namespace Utils {
  /** A helper. */
  export class Helper {
    /** Run {@link Cart}. */
    run(): void {}
    /** The name. */
    name = "helper"
  }
}

/** Create a cart. */
export function createCart(): Cart {
  return { id: "1" }
}
`,
}

const getUrl = (project: ProjectReflection, name: string) =>
  getReflectionUrl(project.getChildByName(name))

describe("page URLs", () => {
  it("creates pages for the kinds that have documents by default", async () => {
    const { output, project } = await render({ files })

    expect(Object.keys(output).sort()).toEqual([
      "README.md",
      "Utils/classes/Utils.Helper/page.md",
      "Utils/page.md",
      "enums/Status/page.md",
      "interfaces/Cart/page.md",
    ])
    expect(getUrl(project, "createCart")).toBe("README.md#createcart")
    expect(getUrl(project, "Utils.Helper.run")).toBe(
      "Utils/classes/Utils.Helper/page.md#run"
    )
  })

  it("uses the parent's allowed documents", async () => {
    const { output, project } = await render({
      files,
      options: {
        mdxOutput: true,
        allowedProjectDocuments: {
          Utils: { [ReflectionKind.Method]: true },
        },
      },
    })

    expect(Object.keys(output)).toContain(
      "Utils/Helper/methods/Utils.Helper.run/page.mdx"
    )
    expect(getUrl(project, "Utils.Helper.name")).toBe(
      "Utils/classes/Utils.Helper/page.mdx#name"
    )
  })

  it("creates a separate index when there's a readme", async () => {
    const { output } = await render({
      files: { ...files, "docs.md": "Welcome to the references." },
      options: { readme: "{root}/docs.md" },
    })

    expect(output["README.md"]).toContain("Welcome to the references.")
    expect(output["modules.md"]).toContain("[Cart](interfaces/Cart/page.md)")
  })

  it("supports a custom file name separator", async () => {
    const { output } = await render({
      files,
      options: { formatting: { "^Utils": { fileNameSeparator: "-" } } },
    })

    expect(Object.keys(output)).toContain("Utils/classes/Utils-Helper/page.md")
  })

  it("keeps the casing of anchors when enabled", async () => {
    const { project } = await render({
      files,
      options: { preserveAnchorCasing: true },
    })

    expect(getUrl(project, "createCart")).toBe("README.md#createCart")
  })
})

describe("MedusaRouter", () => {
  it("resolves URLs using the theme's routes", async () => {
    const { project, router } = await render({ files })
    const cart = project.getChildByName("Cart")!
    const helper = project.getChildByName("Utils.Helper")!
    const run = project.getChildByName("Utils.Helper.run")!
    const unknown = new DeclarationReflection("x", ReflectionKind.Variable)

    expect(router).toBeInstanceOf(MedusaRouter)
    expect(router.getFullUrl(cart)).toBe("interfaces/Cart/page.md")
    expect(router.hasOwnDocument(cart)).toBe(true)
    expect(router.getAnchor(run)).toBe("run")
    expect(router.hasOwnDocument(run)).toBe(false)
    expect(router.relativeUrl(helper, cart)).toBe(
      "../../../interfaces/Cart/page.md"
    )
    expect(router.baseRelativeUrl(cart, "assets/x.js")).toBe(
      "../../assets/x.js"
    )
    expect(router.getSlugger(run)).toBe(router.getSlugger(helper))
    expect(router.getSlugger(run)).not.toBe(router.getSlugger(cart))
    expect(router.getLinkTargets()).toContain(run)
    expect(router.hasUrl(unknown)).toBe(false)
    expect(router.getFullUrl(unknown)).toBe("")
  })
})

describe("getRelativeUrl", () => {
  it("resolves URLs relative to the current page", async () => {
    const { theme } = await render({ files })
    theme.location = "Utils/classes/Utils.Helper/page.md"

    expect(theme.getRelativeUrl("interfaces/Cart/page.md")).toBe(
      "../../../interfaces/Cart/page.md"
    )
    expect(theme.getRelativeUrl("Utils/classes/Utils.Helper/page.md")).toBe(
      "./page.md"
    )
    expect(theme.getRelativeUrl("https://medusajs.com")).toBe(
      "https://medusajs.com"
    )
  })
})

describe("formatting options", () => {
  it("merges the options of all patterns matching the location", async () => {
    const { theme } = await render({
      files,
      options: {
        formatting: {
          "*": { maxLevel: 1, expandMembers: true },
          "^interfaces/": { maxLevel: 2 },
          "^enums/": { sortMembers: true },
        },
      },
    })

    expect(theme.getFormattingOptions("interfaces/Cart/page.md")).toEqual({
      maxLevel: 2,
      expandMembers: true,
    })
    theme.location = ""
    expect(theme.getFormattingOptionsForLocation()).toEqual({})
  })
})

describe("markdown pages", () => {
  it("renders members, links, and sources", async () => {
    const { output } = await render({ files })
    const page = output["Utils/classes/Utils.Helper/page.md"]

    expect(page).toContain("# Helper")
    expect(page).toContain("A helper.")
    expect(page).toContain("Run [Cart](../../../interfaces/Cart/page.md).")
    expect(page).toContain("`run(): void`")
    expect(page).toMatch(/\[index\.ts:\d+\]\(https:\/\/github\.com\/index\.ts/)
    expect(page).not.toMatch(/\n{3,}/)
  })

  it("renders frontmatter, imports, and sections", async () => {
    const { output } = await render({
      files,
      options: {
        mdxOutput: true,
        hideBreadcrumbs: true,
        formatting: {
          "^interfaces/": {
            frontmatterData: { slug: "/references/{{alias-lower}}" },
            mdxImports: [`import { TypeList } from "docs-ui"`],
            reflectionTitle: { kind: true, suffix: "Reference" },
            startSections: ["Start"],
            endSections: ["End"],
          },
        },
      },
    })

    expect(output["interfaces/Cart/page.mdx"]).toMatch(
      /^---\nslug: \/references\/cart\n---\n\nimport { TypeList } from "docs-ui"\n\n# Interface: Cart Reference\n\n---\n\nStart\n\n[\s\S]*---\n\nEnd\n$/
    )
  })
})
