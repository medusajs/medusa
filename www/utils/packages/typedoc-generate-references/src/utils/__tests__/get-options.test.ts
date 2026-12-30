import path from "path"
import { describe, expect, it } from "vitest"
import { baseOptions } from "../../constants/base-options.js"
import { rootPathPrefix } from "../../constants/general.js"
import getModelOptions from "../get-model-options.js"
import getModuleOptions from "../get-module-options.js"
import getOptions, { getEntryPoints } from "../get-options.js"

const fromRoot = (filePath: string) => path.join(rootPathPrefix, filePath)

describe("getEntryPoints", () => {
  it.each([
    ["a path", "packages/a.ts", ["packages/a.ts"]],
    [
      "many paths",
      ["packages/a.ts", "packages/b.ts"],
      ["packages/a.ts", "packages/b.ts"],
    ],
  ])(
    "resolves %s from the root of the monorepo",
    (_, entryPoints, expected) => {
      expect(getEntryPoints(entryPoints)).toEqual(expected.map(fromRoot))
    }
  )
})

describe("getOptions", () => {
  const options = {
    entryPointPath: "packages/a.ts",
    tsConfigName: "types.json",
    name: "test",
  }

  it("adds the paths of the reference to the base options", () => {
    expect(getOptions(options)).toEqual({
      ...baseOptions,
      name: "test",
      entryPoints: [fromRoot("packages/a.ts")],
      tsconfig: fromRoot("www/utils/packages/typedoc-config/types.json"),
      json: fromRoot("www/utils/generated/typedoc-json-output/test.json"),
    })
  })

  it("supports a custom JSON file name", () => {
    expect(getOptions({ ...options, jsonFileName: "0-test" }).json).toBe(
      fromRoot("www/utils/generated/typedoc-json-output/0-test.json")
    )
  })

  it("adds plugins to the base plugins", () => {
    expect(getOptions({ ...options, plugin: ["custom"] }).plugin).toEqual([
      ...baseOptions.plugin!,
      "custom",
    ])
  })

  it("overrides the base options", () => {
    expect(getOptions({ ...options, exclude: ["dist"] }).exclude).toEqual([
      "dist",
    ])
  })
})

describe("getModuleOptions", () => {
  it("uses the module's service", () => {
    expect(getModuleOptions({ moduleName: "cart" })).toMatchObject({
      name: "cart",
      entryPoints: [fromRoot("packages/core/types/src/cart/service.ts")],
    })
  })

  it("supports custom options", () => {
    expect(
      getModuleOptions({
        moduleName: "cart",
        typedocOptions: { entryPoints: ["custom.ts"] },
      }).entryPoints
    ).toEqual(["custom.ts"])
  })
})

describe("getModelOptions", () => {
  it("adds the diagrams to the module's models", () => {
    const entryPoint = "packages/modules/cart/src/models/index.ts"

    expect(getModelOptions({ moduleName: "cart" })).toMatchObject({
      name: "cart-models",
      entryPoints: [fromRoot(entryPoint)],
      diagramAddToFile: entryPoint,
      diagramDMLAddToFile: entryPoint,
    })
  })

  it("adds the diagrams to the custom entry point", () => {
    expect(
      getModelOptions({
        moduleName: "cart",
        typedocOptions: { entryPoints: ["/custom.ts"] },
      })
    ).toMatchObject({
      entryPoints: ["/custom.ts"],
      diagramAddToFile: "/custom.ts",
      diagramDMLAddToFile: "/custom.ts",
    })
  })
})
