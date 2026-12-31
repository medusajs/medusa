import path from "path"
import { describe, expect, it, vi } from "vitest"
import dirname from "../dirname.js"
import docblockToYaml from "../docblock-to-yaml.js"
import filterFiles from "../filter-files.js"
import getBasePath from "../get-base-path.js"
import getMonorepoRoot from "../get-monorepo-root.js"
import {
  getEventsOutputBasePath,
  getOasOutputBasePath,
  getRouteExamplesOutputBasePath,
} from "../get-output-base-paths.js"
import { isLevelExceeded, maybeIncrementLevel } from "../level-utils.js"
import { normalizeName } from "../str-formatting.js"
import toJsonFormatted from "../to-json-formatted.js"
import { createProject } from "../../__tests__/project.js"

describe("dirname", () => {
  it("returns the directory of a file URL", () => {
    expect(dirname("file:///a/b/c.js")).toBe(path.normalize("/a/b"))
  })
})

describe("docblockToYaml", () => {
  it("strips the docblock syntax and keeps the indentation", () => {
    expect(docblockToYaml("/**\n * a:\n *   b: 1\n */\n")).toBe("a:\n  b: 1")
  })

  it("strips the asterisk of blank lines without trailing whitespace", () => {
    expect(docblockToYaml("/**\n * a: 1\n *\n * b: 2\n */")).toBe(
      "a: 1\n\nb: 2"
    )
  })

  it("keeps asterisks that are part of the content", () => {
    expect(docblockToYaml("/**\n * a: 2 * 3\n */")).toBe("a: 2 * 3")
  })
})

describe("filterFiles", () => {
  it("keeps the source files of supported packages", () => {
    const files = [
      "packages/medusa/src/api/admin/products/route.ts",
      "packages/core/types/src/product/common.ts",
      "/root/packages/medusa/src/index.js",
      "packages/medusa-react/src/hooks/index.tsx",
    ]

    expect(filterFiles(files)).toEqual(files)
  })

  it("removes other files", () => {
    expect(
      filterFiles([
        "packages/medusa/package.json",
        "packages/medusa/dist/index.js",
        "packages/modules/product/src/index.ts",
        "packages/medusa/src/README.md",
        "www/apps/book/app/page.tsx",
      ])
    ).toEqual([])
  })
})

describe("getBasePath", () => {
  it.each([
    ["/root/packages/medusa/src/index.ts", "packages/medusa/src/index.ts"],
    ["/root/src/index.ts", "src/index.ts"],
    ["index.ts", "index.ts"],
  ])("retrieves the base path of %s", (fileName, expected) => {
    expect(getBasePath(fileName)).toBe(expected)
  })
})

describe("getMonorepoRoot", () => {
  it("uses the environment variable if it's set", () => {
    vi.stubEnv("MONOREPO_ROOT_PATH", "/monorepo")
    expect(getMonorepoRoot()).toBe("/monorepo")
    vi.unstubAllEnvs()
  })

  it("infers the root from the file's path", () => {
    vi.stubEnv("MONOREPO_ROOT_PATH", "")
    expect(getMonorepoRoot()).toBe(
      path.resolve(import.meta.dirname, "../../../../../../..")
    )
    vi.unstubAllEnvs()
  })
})

describe("output base paths", () => {
  it("are under the generated directory of the monorepo", () => {
    const { resolve } = createProject()

    expect(getOasOutputBasePath()).toBe(
      resolve("www/utils/generated/oas-output")
    )
    expect(getEventsOutputBasePath()).toBe(
      resolve("www/utils/generated/events-output.json")
    )
    expect(getRouteExamplesOutputBasePath()).toBe(
      resolve("www/utils/generated/route-examples-output/route-examples.json")
    )
  })
})

describe("level utils", () => {
  it("only increments the level of objects", () => {
    expect(maybeIncrementLevel(1, "object")).toBe(2)
    expect(maybeIncrementLevel(1, "array")).toBe(1)
    expect(maybeIncrementLevel(1, "oneOf")).toBe(1)
  })

  it("exceeds the level only when it's greater than the maximum", () => {
    expect(isLevelExceeded(7, 7)).toBe(false)
    expect(isLevelExceeded(8, 7)).toBe(true)
  })
})

describe("normalizeName", () => {
  it.each([
    ["CreateProductDTO", "Product"],
    ["upsertCartDTO", "Cart"],
    ["FilterableOrderProps", "Order"],
    ["IProductModuleService", "Product"],
    ["Item", "Item"],
  ])("normalizes %s to %s", (name, expected) => {
    expect(normalizeName(name)).toBe(expected)
  })
})

describe("toJsonFormatted", () => {
  it("indents the JSON with tabs", () => {
    expect(toJsonFormatted({ a: 1 })).toBe('{\n\t"a": 1\n}')
  })
})
