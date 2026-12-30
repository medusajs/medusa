import { DeclarationReflection, ReferenceType, ReflectionKind } from "typedoc"
import { describe, expect, it } from "vitest"
import { load as legacyConversion } from "../legacy-conversion.js"
import { load as resolveReferences } from "../resolve-references-plugin.js"
import { convert } from "./project.js"
import { getSummary, getTag, getTree } from "./tree.js"

describe("legacy-conversion", () => {
  const files = {
    "index.ts": `export * from "./create"
export * as HttpTypes from "./types"
export * from "./types"`,
    "types.ts": "export interface Cart { id: string }",
    "create.ts": `
declare function create(): (input: string) => void
/**
 * Create a cart.
 * @example
 * createCart("a")
 */
export const createCart = create()
export const value = 1`,
  }

  it("converts callable variables as functions with comments", async () => {
    const { project } = await convert({ files, load: legacyConversion })
    const createCart = project.getChildByName(
      "createCart"
    ) as DeclarationReflection
    const signature = createCart.signatures?.[0]

    expect(createCart.kind).toBe(ReflectionKind.Function)
    expect(getSummary(createCart.comment)).toBe("Create a cart.")
    expect(getSummary(signature?.comment)).toBe("Create a cart.")
    expect(getTag(signature?.comment, "@example")).toContain(`createCart("a")`)
    expect(signature?.comment?.hasModifier("@function")).toBe(false)
    expect(project.getChildByName("value")?.kind).toBe(ReflectionKind.Variable)
  })

  it("keeps declarations in exported namespaces", async () => {
    const { project } = await convert({ files, load: legacyConversion })

    expect(getTree(project)).toContain("Interface HttpTypes.Cart")
  })
})

describe("resolve-references-plugin", () => {
  const files = {
    "index.ts": `
type Input = { id: string }
const local = (input: string) => input
export function run(input: Input) {}
`,
  }
  const options = { enableInternalResolve: true, internalModule: "internal" }

  it("adds referenced types that aren't exported", async () => {
    const { project } = await convert({
      files,
      options,
      load: resolveReferences,
    })
    const run = project.getChildByName("run") as DeclarationReflection
    const input = run.signatures?.[0].parameters?.[0].type as ReferenceType

    expect(getTree(project)).toEqual(
      expect.arrayContaining(["Module internal", "Type Alias internal.Input"])
    )
    expect(input.reflection).toBe(project.getChildByName("internal.Input"))
  })

  it("adds them to the project without an internal module", async () => {
    const { project } = await convert({
      files,
      options: { enableInternalResolve: true },
      load: resolveReferences,
    })

    expect(project.getChildByName("Input")).toBeDefined()
    expect(getTree(project).join()).not.toContain("Module")
  })

  it("adds local variables if enabled", async () => {
    const { project } = await convert({
      files,
      options: { ...options, checkVariables: true },
      load: resolveReferences,
    })

    expect(getTree(project).join()).toMatch(/Function internal[\d.]+\.local/)
  })

  it("does nothing if disabled", async () => {
    const { project } = await convert({ files, load: resolveReferences })

    expect(getTree(project)).toEqual(["Function run"])
  })
})
