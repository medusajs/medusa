import { describe, expect, it } from "vitest"
import { NamespaceGenerateDetails } from "types"
import { GenerateCustomNamespacePlugin } from "../generate-custom-namespaces.js"
import { load as pathNamespaces } from "../generate-path-namespaces.js"
import { convert } from "./project.js"
import { getSummary, getTree } from "./tree.js"

describe("generate-path-namespaces", () => {
  const files = {
    "index.ts": `export * from "./cart/steps/add"
export * from "./cart/utils"
export * from "./flat/run"
export * from "./vars/value"
export function other() {}`,
    "cart/steps/add.ts": `export function add() {}
export interface AddInput { id: string }
/** @ignore */
export const ignored = 1`,
    "cart/utils.ts": "export function format() {}",
    "flat/run.ts": "export function run() {}",
    "vars/value.ts": "export const value = 1",
  }
  const generatePathNamespaces: NamespaceGenerateDetails[] = [
    {
      name: "Cart",
      description: "Cart functions.",
      pathPattern: "**/cart/**",
      children: [
        { name: "Steps", pathPattern: "**/cart/steps/**" },
        { name: "Empty", pathPattern: "**/cart/empty/**" },
      ],
    },
    { name: "Flat", pathPattern: "**/flat/**" },
    { name: "Vars", pathPattern: "**/vars/**" },
    { name: "None", pathPattern: "**/none/**" },
  ]
  const options = { enablePathNamespaceGenerator: true, generatePathNamespaces }

  it("moves declarations to the most specific namespace", async () => {
    const { project } = await convert({ files, load: pathNamespaces, options })
    const tree = getTree(project)

    expect(tree).toEqual(
      expect.arrayContaining([
        "Namespace Cart",
        "Function Cart.Steps.add",
        "Function Cart.format",
        "Function other",
      ])
    )
    expect(tree).not.toContain("Function add")
    expect(tree).not.toContain("Variable Cart.Steps.ignored")
    expect(getSummary(project.getChildByName("Cart")?.comment)).toBe(
      "Cart functions."
    )
  })

  it("keeps namespaces that only have functions directly in them", async () => {
    const { project } = await convert({ files, load: pathNamespaces, options })

    expect(getTree(project)).toContain("Function Flat.run")
  })

  it("removes namespaces that don't have functions", async () => {
    const { project } = await convert({ files, load: pathNamespaces, options })
    const namespaces = getTree(project).filter((item) =>
      item.startsWith("Namespace")
    )

    expect(namespaces.sort()).toEqual([
      "Namespace Cart",
      "Namespace Cart.Steps",
      "Namespace Flat",
    ])
  })

  it("moves declarations out of modules and removes empty modules", async () => {
    const { project } = await convert({
      load: pathNamespaces,
      options,
      entryPoints: ["index.ts", "other.ts"],
      files: {
        ...files,
        "index.ts": `export * from "./flat/run"`,
        "other.ts": "export function other() {}",
      },
    })

    expect(getTree(project).sort()).toEqual([
      "Function Flat.run",
      "Function other.other",
      "Module other",
      "Namespace Flat",
    ])
  })

  it("does nothing if disabled", async () => {
    const { project } = await convert({
      files,
      load: pathNamespaces,
      options: { generatePathNamespaces },
    })

    expect(getTree(project).join()).not.toContain("Namespace")
  })
})

describe("GenerateCustomNamespacePlugin", () => {
  const load = (
    app: ConstructorParameters<typeof GenerateCustomNamespacePlugin>[0]
  ) => {
    new GenerateCustomNamespacePlugin(app)
  }
  const files = {
    "index.ts": `/**
 * Property methods.
 * @customNamespace Model.Property
 * @packageDocumentation
 */

/**
 * @customNamespace Model.Property
 * @category Types
 */
export function text() {}

/** @customNamespace Model */
export function define() {}

export function other() {}`,
  }

  it("moves tagged declarations to nested namespaces", async () => {
    const { project } = await convert({
      files,
      load,
      options: { generateCustomNamespaces: true },
    })

    expect(getTree(project).sort()).toEqual([
      "Function Model.Property.text",
      "Function Model.define",
      "Function other",
      "Namespace Model",
      "Namespace Model.Property",
    ])
    const property = project.getChildByName("Model.Property") as {
      categories?: { title: string }[]
    } & NonNullable<ReturnType<typeof project.getChildByName>>
    expect(getSummary(property.comment)).toBe("Property methods.")
    expect(property.categories?.map(({ title }) => title)).toContain("Types")
    expect(
      project
        .getChildByName("Model.Property.text")
        ?.comment?.getTag("@customNamespace")
    ).toBeUndefined()
  })

  it("applies the name prefix and parent namespace", async () => {
    const { project } = await convert({
      files,
      load,
      options: {
        generateCustomNamespaces: true,
        customNamespaceNamePrefix: "My",
      },
    })
    const tree = getTree(project)

    expect(tree).toContain("Function MyModel.MyProperty.text")
    expect(tree.join()).not.toContain("undefined")
  })
})
