import { existsSync, readdirSync } from "fs"
import path from "path"
import ts from "typescript"
import { describe, expect, it } from "vitest"

const CONFIG_DIR = path.join(__dirname, "..")

const configs = readdirSync(CONFIG_DIR).filter(
  (file) =>
    file.endsWith(".json") && !["package.json", "tsdoc.json"].includes(file)
)

type RawConfig = {
  extends: string[]
  include: string[]
}

function parseConfig(file: string) {
  const configPath = path.join(CONFIG_DIR, file)
  const errors: ts.Diagnostic[] = []
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (error) => errors.push(error),
    }
  )

  return {
    raw: ts.readConfigFile(configPath, ts.sys.readFile).config as RawConfig,
    options: parsed?.options || {},
    fileNames: parsed?.fileNames || [],
    errors: [...errors, ...(parsed?.errors || [])].map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, "\n")
    ),
  }
}

const isInside = (parent: string, child: string) =>
  !path.relative(parent, child).startsWith("..")

describe.each(configs)("%s", (file) => {
  const { raw, options, fileNames, errors } = parseConfig(file)
  const include = raw.include.map((dir) => path.join(CONFIG_DIR, dir))

  it("is a valid config", () => {
    expect(errors).toEqual([])
  })

  it("includes the source files of the package it extends", () => {
    const [packageDir] = raw.extends.map((config) =>
      path.dirname(path.join(CONFIG_DIR, config))
    )

    expect(include).toContain(path.join(packageDir, "src"))
  })

  it("only includes existing directories that have files", () => {
    include.forEach((dir) => {
      expect(existsSync(dir), dir).toBe(true)
      expect(
        fileNames.some((fileName) => isInside(dir, fileName)),
        dir
      ).toBe(true)
    })
  })

  it("has a root directory that contains all files", () => {
    expect(options.rootDir).toBeDefined()
    expect(
      fileNames.filter((fileName) => !isInside(options.rootDir!, fileName))
    ).toEqual([])
  })

  it("excludes dependencies", () => {
    expect(
      fileNames.filter((fileName) => fileName.includes("/node_modules/"))
    ).toEqual([])
  })
})

describe("ui.json", () => {
  it("excludes stories and tests", () => {
    const { fileNames } = parseConfig("ui.json")

    expect(
      fileNames.filter((fileName) => /\.(stories|spec)\.tsx?$/.test(fileName))
    ).toEqual([])
  })
})
