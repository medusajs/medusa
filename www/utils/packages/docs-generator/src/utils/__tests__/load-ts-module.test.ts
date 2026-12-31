import { describe, expect, it } from "vitest"
import { createProject } from "../../__tests__/project.js"
import loadTsModule from "../load-ts-module.js"

describe("loadTsModule", () => {
  it("evaluates a file's exports and its relative imports", () => {
    const { resolve } = createProject({
      "a.ts": `import { fields } from "./dir"\nexport const all: string[] = [...fields, "b"]`,
      "dir/index.ts": `export const fields = ["a"]`,
    })

    expect(loadTsModule(resolve("a")).all).toEqual(["a", "b"])
  })

  it("supports circular imports", () => {
    const { resolve } = createProject({
      "a.ts": `import { b } from "./b"\nexport const a = "a"\nexport const getB = () => b`,
      "b.ts": `import { a } from "./a"\nexport const b = "b"\nexport const getA = () => a`,
    })

    const { getB } = loadTsModule(resolve("a")) as { getB: () => string }
    const { getA } = loadTsModule(resolve("b")) as { getA: () => string }
    expect([getA(), getB()]).toEqual(["a", "b"])
  })

  it("caches the evaluated exports", () => {
    const { resolve } = createProject({ "a.ts": "export const a = {}" })

    expect(loadTsModule(resolve("a"))).toBe(loadTsModule(resolve("a.ts")))
  })

  it("throws if the file doesn't exist", () => {
    const { resolve } = createProject()

    expect(() => loadTsModule(resolve("missing"))).toThrow(
      "Couldn't resolve the module"
    )
  })

  it("throws for external modules each time the file is loaded", () => {
    const { resolve } = createProject({
      "a.ts": `import { z } from "zod"\nexport const a = z.string()`,
    })

    for (let i = 0; i < 2; i++) {
      expect(() => loadTsModule(resolve("a"))).toThrow(
        `Can't load the external module "zod"`
      )
    }
  })
})
