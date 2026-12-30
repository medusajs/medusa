import { existsSync } from "fs"
import path from "path"
import ts from "typescript"
import { TypeDocOptions } from "typedoc"
import { describe, expect, it } from "vitest"
import getModelOptions from "../../utils/get-model-options.js"
import getModuleOptions from "../../utils/get-module-options.js"
import customOptions from "../custom-options.js"
import { rootPathPrefix } from "../general.js"
import { customModulesOptions } from "../references-details.js"
import allReferences, { modules } from "../references.js"

const references: [string, Partial<TypeDocOptions>][] = [
  ...modules.flatMap((moduleName): [string, Partial<TypeDocOptions>][] => [
    [
      moduleName,
      getModuleOptions({
        moduleName,
        typedocOptions: customModulesOptions[moduleName],
      }),
    ],
    [
      `${moduleName}-models`,
      getModelOptions({
        moduleName,
        typedocOptions: customModulesOptions[`${moduleName}-models`],
      }),
    ],
  ]),
  ...Object.entries(customOptions),
]

const configFiles = new Map<string, string[]>()

function getConfigFiles(configPath: string) {
  if (!configFiles.has(configPath)) {
    const config = ts.getParsedCommandLineOfConfigFile(
      configPath,
      {},
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
    )
    configFiles.set(configPath, config?.fileNames || [])
  }

  return configFiles.get(configPath)!
}

describe("references", () => {
  it("lists each reference once", () => {
    expect(allReferences).toEqual([...new Set(allReferences)])
  })

  it("has options for each custom reference", () => {
    expect(Object.keys(customOptions).sort()).toEqual(
      allReferences.filter((name) => !modules.includes(name)).sort()
    )
  })

  it("writes each reference to a different file", () => {
    const files = references.map(([, { json }]) => json)

    expect(files).toEqual([...new Set(files)])
  })

  it.each(references)(
    "%s has a TypeScript config that includes its entry points",
    (_, { entryPoints, tsconfig }) => {
      expect(existsSync(tsconfig!), tsconfig).toBe(true)
      entryPoints!.forEach((entryPoint) => {
        expect(
          getConfigFiles(tsconfig!).some((file) => file.startsWith(entryPoint)),
          entryPoint
        ).toBe(true)
      })
    }
  )

  it.each(references.filter(([, options]) => "diagramDMLAddToFile" in options))(
    "%s adds its diagrams to an existing file",
    (_, options) => {
      const { diagramAddToFile, diagramDMLAddToFile } = options as Record<
        string,
        string
      >

      ;[diagramAddToFile, diagramDMLAddToFile].forEach((file) => {
        expect(existsSync(path.resolve(rootPathPrefix, file)), file).toBe(true)
      })
    }
  )
})
