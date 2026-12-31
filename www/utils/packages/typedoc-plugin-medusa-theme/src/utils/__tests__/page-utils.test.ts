import {
  Comment,
  CommentTag,
  DeclarationReflection,
  ReflectionKind,
} from "typedoc"
import { describe, expect, it } from "vitest"
import type { Parameter } from "../../types.js"
import { camelToTitleCase, formatContents, stripCode } from "../../utils.js"
import { formatParameterComponent } from "../format-parameter-component.js"
import { getPageFrontmatter } from "../frontmatter.js"
import {
  getAlias,
  replaceTemplateVariables,
} from "../reflection-template-strings.js"
import { getPackageNameForWorkflowReflection } from "../workflow-utils.js"

function createMethod() {
  const parent = new DeclarationReflection(
    "ICartService",
    ReflectionKind.Interface
  )
  const method = new DeclarationReflection(
    "createCarts",
    ReflectionKind.Method,
    parent
  )
  method.comment = new Comment(
    [],
    [
      new CommentTag("@summary", [{ kind: "text", text: "Create carts." }]),
      new CommentTag("@tags", [{ kind: "text", text: "cart, server" }]),
    ]
  )
  return method
}

describe("replaceTemplateVariables", () => {
  it("replaces the reflection's variables", () => {
    expect(
      replaceTemplateVariables(
        createMethod(),
        "{{alias}} {{alias-lower}} {{kind}} {{parent.alias}} {{parent.alias-lower}} {{summary}}"
      )
    ).toBe(
      "createCarts createcarts method ICartService icartservice Create carts."
    )
  })

  it("uses empty values for variables that can't be resolved", () => {
    const reflection = new DeclarationReflection("Cart", ReflectionKind.Class)

    expect(
      replaceTemplateVariables(
        reflection,
        "[{{parent.alias}}{{parent.parent.alias}}{{kind}}{{summary}}]"
      )
    ).toBe("[]")
    expect(replaceTemplateVariables(reflection)).toBe("")
  })
})

describe("getAlias", () => {
  it("creates a path-safe name", () => {
    expect(
      getAlias(
        new DeclarationReflection("Steps a/b-c", ReflectionKind.Namespace)
      )
    ).toBe("Steps_a_b-c")
    expect(
      getAlias(new DeclarationReflection("core-flows", ReflectionKind.Module))
    ).toBe("core_flows")
  })
})

describe("getPageFrontmatter", () => {
  it("resolves variables and adds unique tags", () => {
    const frontmatterData = {
      slug: "/references/{{alias}}",
      tags: ["server"],
      sidebar_depth: 2,
    }

    expect(
      getPageFrontmatter({ frontmatterData, reflection: createMethod() })
    ).toEqual({
      slug: "/references/createCarts",
      tags: ["server", "cart"],
      sidebar_depth: 2,
    })
    expect(frontmatterData.tags).toEqual(["server"])
  })

  it("returns nothing when there's no frontmatter", () => {
    expect(
      getPageFrontmatter({
        frontmatterData: undefined,
        reflection: createMethod(),
      })
    ).toBeUndefined()
  })
})

describe("formatParameterComponent", () => {
  const createItem = (name: string, optional: boolean): Parameter => ({
    name,
    type: "`string`",
    optional,
    expandable: false,
  })

  it("shows required items first and formats extra props", () => {
    const content = formatParameterComponent({
      parameterComponent: "TypeList",
      componentItems: [
        {
          ...createItem("a", true),
          children: [createItem("b", true), createItem("c", false)],
        },
        createItem("d", false),
      ],
      extraProps: { openedLevel: 1, expandUrl: "https://medusajs.com" },
      sectionTitle: "run",
    })

    expect(content.match(/"name":"\w"/g)).toEqual([
      `"name":"d"`,
      `"name":"a"`,
      `"name":"c"`,
      `"name":"b"`,
    ])
    expect(content).toMatch(
      / openedLevel=\{1\} expandUrl="https:\/\/medusajs\.com" sectionTitle="run"\/>$/
    )
  })

  it("keeps the order of a large number of optional items", () => {
    const names = Array.from({ length: 100 }, (_, index) => `item_${index}`)
    const content = formatParameterComponent({
      parameterComponent: "TypeList",
      componentItems: names.map((name) => createItem(name, true)),
      sectionTitle: "run",
    })

    expect(
      [...content.matchAll(/"name":"(\w+)"/g)].map(([, name]) => name)
    ).toEqual(names)
  })
})

describe("getPackageNameForWorkflowReflection", () => {
  it("uses the package of the workflow's source", () => {
    const workflow = new DeclarationReflection(
      "createCartWorkflow",
      ReflectionKind.Function
    )
    expect(getPackageNameForWorkflowReflection(workflow)).toBe(
      "@medusajs/medusa/core-flows"
    )

    workflow.sources = [
      { fileName: "plugins/loyalty/src/index.ts" },
    ] as DeclarationReflection["sources"]
    expect(getPackageNameForWorkflowReflection(workflow)).toBe(
      "@medusajs/loyalty-plugin/workflows"
    )
  })
})

describe("text utilities", () => {
  it("formats text", () => {
    expect(formatContents("\n\na\n\n\n\nb!spaces  \n")).toBe("a\n\nb\n")
    expect(stripCode("```ts\nconst a = 1\n```")).toBe("const a = 1")
    expect(camelToTitleCase("typeParam")).toBe("Type Param")
  })
})
