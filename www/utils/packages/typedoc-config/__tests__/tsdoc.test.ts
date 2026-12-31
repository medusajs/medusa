import { readdirSync, readFileSync } from "fs"
import path from "path"
import { Application } from "typedoc"
import { beforeAll, describe, expect, it } from "vitest"
import tsdoc from "../tsdoc.json"

const PACKAGES_DIR = path.join(__dirname, "..", "..")

const getTagNames = (kind: string) =>
  tsdoc.tagDefinitions
    .filter(({ syntaxKind }) => syntaxKind === kind)
    .map(({ tagName }) => tagName)

let blockTags: readonly string[]
let modifierTags: readonly string[]

beforeAll(async () => {
  const app = await Application.bootstrap({
    tsconfig: path.join(__dirname, "..", "types.json"),
  })
  blockTags = app.options.getValue("blockTags")
  modifierTags = app.options.getValue("modifierTags")
})

describe("tsdoc.json", () => {
  it("defines each tag once", () => {
    const names = tsdoc.tagDefinitions.map(({ tagName }) => tagName)

    expect(names).toEqual([...new Set(names)])
  })

  it("adds the custom tags to Typedoc's options", () => {
    expect(blockTags).toEqual(expect.arrayContaining(getTagNames("block")))
    expect(modifierTags).toEqual(
      expect.arrayContaining(getTagNames("modifier"))
    )
  })

  it("keeps Typedoc's default tags", () => {
    expect(blockTags).toEqual(
      expect.arrayContaining(["@param", "@returns", "@example", "@since"])
    )
    expect(modifierTags).toEqual(
      expect.arrayContaining(["@ignore", "@internal", "@interface"])
    )
  })

  it("defines the modifiers that the documentation packages check", () => {
    const checkedModifiers = readdirSync(PACKAGES_DIR)
      .flatMap((name) => getSourceFiles(path.join(PACKAGES_DIR, name, "src")))
      .flatMap((file) => [
        ...readFileSync(file, "utf-8").matchAll(
          /hasModifier\(\s*["'`](@\w+)["'`]/g
        ),
      ])
      .map(([, tagName]) => tagName)

    expect(checkedModifiers).toContain("@expandable")
    expect(
      checkedModifiers.filter((tagName) => !modifierTags.includes(tagName))
    ).toEqual([])
  })
})

function getSourceFiles(directory: string): string[] {
  try {
    return readdirSync(directory, { recursive: true, encoding: "utf-8" })
      .filter((file) => file.endsWith(".ts") && !file.includes("__tests__"))
      .map((file) => path.join(directory, file))
  } catch {
    return []
  }
}
