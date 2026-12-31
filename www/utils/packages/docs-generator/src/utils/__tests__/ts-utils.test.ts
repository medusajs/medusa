import ts from "typescript"
import { describe, expect, it } from "vitest"
import {
  createProject,
  findNamed,
  findNode,
  parseSource,
} from "../../__tests__/project.js"
import getCorrectZodTypeName from "../get-correct-zod-type-name.js"
import getSymbol from "../get-symbol.js"
import isZodObject from "../is-zod-object.js"
import {
  getCustomNamespaceTag,
  shouldHaveCustomNamespace,
} from "../medusa-react-utils.js"

const ZOD_SOURCE = `
type Prettify<T> = T
type identity<T> = T
type V3Output = identity<{ id: string }>
type V4Output = Prettify<{ id: string }>
type Request<T> = { body: T }
declare const v3Request: Request<V3Output>
declare const v4Request: Request<V4Output>
declare const request: Request<Plain>
interface Plain { id: string }
`

describe("getSymbol", () => {
  it("retrieves the symbol of the variable in a statement", () => {
    const { sourceFile, checker } = parseSource("const a = 1")

    expect(getSymbol(sourceFile.statements[0], checker)?.name).toBe("a")
  })

  it("returns undefined for nodes without a symbol", () => {
    const { sourceFile, checker } = parseSource("a()")

    expect(getSymbol(sourceFile.statements[0], checker)).toBe(undefined)
  })
})

describe("zod utils", () => {
  const getRequest = (name: string) => {
    const { sourceFile, checker } = parseSource(ZOD_SOURCE)
    const typeReferenceNode = (
      findNamed(sourceFile, name) as ts.VariableDeclaration
    ).type as ts.TypeReferenceNode

    return {
      typeReferenceNode,
      itemType: checker.getTypeFromTypeNode(
        typeReferenceNode.typeArguments![0]
      ),
    }
  }

  it("detects types inferred from Zod", () => {
    expect(isZodObject(getRequest("v3Request").itemType)).toBe(true)
    expect(isZodObject(getRequest("v4Request").itemType)).toBe(true)
    expect(isZodObject(getRequest("request").itemType)).toBe(false)
  })

  it("retrieves the type's name only for Zod types", () => {
    expect(getCorrectZodTypeName(getRequest("v4Request"))).toBe("V4Output")
    expect(getCorrectZodTypeName(getRequest("request"))).toBe(undefined)
  })
})

describe("medusa-react utils", () => {
  const getFunction = (filePath: string) => {
    const { resolve } = createProject()

    return findNode(
      ts.createSourceFile(
        resolve(filePath),
        "export function useA() {}",
        ts.ScriptTarget.ES2021,
        true
      ),
      ts.isFunctionDeclaration
    )
  }

  it.each([
    ["hooks/admin/price-lists/queries.ts", "Hooks.Admin.Price Lists"],
    ["contexts/cart.tsx", "Providers.Cart"],
    ["helpers/index.ts", "Utilities"],
  ])("retrieves the namespace of %s", (file, expected) => {
    expect(
      getCustomNamespaceTag(getFunction(`packages/medusa-react/src/${file}`))
    ).toBe(`@customNamespace ${expected}`)
  })

  it("adds the namespace only to supported files and kinds", () => {
    const node = getFunction("packages/medusa-react/src/contexts/cart.tsx")

    expect(shouldHaveCustomNamespace(node)).toBe(true)
    expect(shouldHaveCustomNamespace(node.name!)).toBe(false)
    expect(
      shouldHaveCustomNamespace(getFunction("packages/medusa/src/index.ts"))
    ).toBe(false)
  })
})
