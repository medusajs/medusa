import path from "path"
import {
  Comment,
  CommentTag,
  DeclarationReflection,
  ProjectReflection,
} from "typedoc"
import { pathToFileURL } from "url"
import { afterEach, describe, expect, it } from "vitest"
import { getDirname } from "../general-utils.js"
import { getProjectChild } from "../get-project-child.js"
import {
  allChildrenHaveOwnDocument,
  clearReflectionRoutes,
  getReflectionAnchor,
  getReflectionRoute,
  getReflectionUrl,
  getRoutedReflections,
  reflectionHasOwnDocument,
  setReflectionRoute,
} from "../reflection-routes.js"
import {
  addTagsToReflection,
  getTagComments,
  getTagsAsArray,
} from "../tag-utils.js"
import { findReflectionInNamespaces } from "../workflow-utils.js"
import { convert } from "./convert.js"

afterEach(() => {
  clearReflectionRoutes()
})

describe("getDirname", () => {
  it("gets the directory of a file", () => {
    const file = path.resolve("directory", "file.js")

    expect(getDirname(pathToFileURL(file).href)).toBe(path.dirname(file))
  })
})

describe("reflection routes", () => {
  it("stores the routes of reflections", async () => {
    const { get } = await convert(
      "export type First = string\nexport type Second = string"
    )
    const first = get("First")
    const second = get("Second")
    setReflectionRoute(first, {
      url: "first/page.mdx",
      anchor: "first",
      hasOwnDocument: true,
    })

    expect(getReflectionUrl(first)).toBe("first/page.mdx")
    expect(getReflectionAnchor(first)).toBe("first")
    expect(reflectionHasOwnDocument(first)).toBe(true)
    expect(getRoutedReflections()).toEqual([first])
    expect(getReflectionRoute(second)).toBeUndefined()
    expect(getReflectionRoute()).toBeUndefined()
    expect(reflectionHasOwnDocument(second)).toBe(false)
    expect(allChildrenHaveOwnDocument({ children: [first] })).toBe(true)
    expect(allChildrenHaveOwnDocument({ children: [first, second] })).toBe(
      false
    )

    clearReflectionRoutes()
    expect(getRoutedReflections()).toEqual([])
  })
})

describe("getProjectChild", () => {
  it("finds children in the project, its modules, and its parent", async () => {
    const { project } = await convert({
      "first.ts": "export type First = string",
      "second.ts": "export type Second = string",
    })
    const nestedProject = new ProjectReflection("nested", project.files)
    nestedProject.parent = project

    expect(getProjectChild(project, "first")?.name).toBe("first")
    expect(getProjectChild(project, "Second")?.name).toBe("Second")
    expect(getProjectChild(project, "Types.Second")?.name).toBe("Second")
    expect(getProjectChild(nestedProject, "Second")?.name).toBe("Second")
    expect(getProjectChild(project, "Third")).toBeUndefined()
  })
})

describe("findReflectionInNamespaces", () => {
  it("finds children in nested namespaces", async () => {
    const { project } = await convert(`
export type TopLevel = string
export namespace First {
  export type Shallow = string
}
export namespace Second {
  export namespace Nested {
    export type Deep = string
  }
}`)

    expect(findReflectionInNamespaces(project, "Shallow")?.getFullName()).toBe(
      "First.Shallow"
    )
    expect(findReflectionInNamespaces(project, "Deep")?.getFullName()).toBe(
      "Second.Nested.Deep"
    )
    expect(findReflectionInNamespaces(project, "TopLevel")).toBeUndefined()
  })
})

describe("tags", () => {
  const getTag = (text: string) =>
    new CommentTag("@tags", [{ kind: "text", text }])
  const getAllTags = (reflection: DeclarationReflection) =>
    getTagComments(reflection).map((tag) => getTagsAsArray(tag))

  it("splits tags", () => {
    expect(getTagsAsArray(getTag("order, cart,order"))).toEqual([
      "order",
      "cart",
    ])
    expect(getTagsAsArray(getTag("order,order"), false)).toEqual([
      "order",
      "order",
    ])
  })

  it("adds tags along with the existing ones", async () => {
    const { get } = await convert("export type Order = string")
    const reflection = get("Order")

    expect(addTagsToReflection(reflection, [])).toEqual([])
    expect(reflection.comment).toBeUndefined()
    expect(addTagsToReflection(reflection, ["order", "order"])).toEqual([
      "order",
    ])
    expect(addTagsToReflection(reflection, ["cart"])).toEqual(["cart", "order"])
    expect(addTagsToReflection(reflection, [])).toEqual(["order"])
    expect(getAllTags(reflection)).toEqual([["order"], ["cart", "order"]])
  })

  it("gets the tags of a function's signatures", async () => {
    const { get } = await convert(
      "export function order(): void {}\nexport type Cart = string"
    )
    const reflection = get("order")
    reflection.signatures![0].comment = new Comment([], [getTag("order")])

    expect(getAllTags(reflection)).toEqual([["order"]])
    expect(getAllTags(get("Cart"))).toEqual([])
  })
})
