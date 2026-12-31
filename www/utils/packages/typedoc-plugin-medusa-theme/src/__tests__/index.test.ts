import { Application } from "typedoc"
import { beforeEach, describe, expect, it } from "vitest"
import { load } from "../index.js"
import { MarkdownThemeOptionsReader } from "../options-reader.js"

let app: Application

beforeEach(async () => {
  app = await Application.bootstrap({ logLevel: "None" })
  load(app)
})

describe("load", () => {
  it("registers the theme's options with their defaults", () => {
    const getValue = (name: string) => app.options.getValue(name)

    expect(getValue("entryDocument")).toBe("README.md")
    expect(getValue("filenameSeparator")).toBe(".")
    expect(getValue("formatting")).toEqual({})
    expect(getValue("hideMembersSymbol")).toBe(true)
    expect(getValue("maxLevel")).toBe(3)
    expect(getValue("mdxOutput")).toBe(false)
    expect(getValue("objectLiteralTypeDeclarationStyle")).toBe("table")
  })

  it("only accepts supported object literal styles", () => {
    const setStyle = (style: string) =>
      app.options.setValue(
        "objectLiteralTypeDeclarationStyle",
        style as "table"
      )

    expect(() => setStyle("component")).not.toThrow()
    expect(() => setStyle("grid")).toThrow(
      "Wrong value for objectLiteralTypeDeclarationStyle"
    )
  })
})

describe("MarkdownThemeOptionsReader", () => {
  it("replaces typedoc's default theme and router", () => {
    new MarkdownThemeOptionsReader().read(app.options)

    expect(app.options.getValue("theme")).toBe("markdown")
    expect(app.options.getValue("router")).toBe("medusa")
  })

  it("keeps a configured theme and router", () => {
    app.options.setValue("theme", "json")
    app.options.setValue("router", "structure")
    new MarkdownThemeOptionsReader().read(app.options)

    expect(app.options.getValue("theme")).toBe("json")
    expect(app.options.getValue("router")).toBe("structure")
  })
})
