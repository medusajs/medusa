import { existsSync, readFileSync } from "fs"
import path from "path"
import { FormattingOptionsType } from "types"
import { kebabToSnake } from "utils"
import { describe, expect, it } from "vitest"
import getModuleOptions from "../../utils/get-module-options.js"
import { rootPathPrefix } from "../general.js"
import mergerJsonOptions from "../merger-json-options.js"
import mergerOptions from "../merger-options.js"
import { customModulesOptions } from "../references-details.js"
import { modules } from "../references.js"

const formatting = mergerOptions.formatting as unknown as FormattingOptionsType
const patterns = Object.entries(formatting).filter(([key]) => key !== "*")

const getServicePattern = (moduleName: string) =>
  Object.keys(formatting).find((key) =>
    key.startsWith(`^${kebabToSnake(moduleName)}/I`)
  )!

describe("mergerJsonOptions", () => {
  it("renders the generated JSON files as a doc-model", () => {
    expect(mergerJsonOptions).toMatchObject({
      theme: "json",
      entryDocument: "_index.json",
      entryPointStrategy: "merge",
      entryPoints: [
        path.join(
          rootPathPrefix,
          "www/utils/generated/typedoc-json-output/*.json"
        ),
      ],
      out: path.join(rootPathPrefix, "www/apps/resources/references"),
      formatting,
    })
  })
})

describe("formatting", () => {
  it.each(patterns)("%s is a valid pattern", (pattern) => {
    expect(() => new RegExp(pattern)).not.toThrow()
  })

  it.each(modules)("uses the name of the %s module's service", (moduleName) => {
    const [, serviceName] = getServicePattern(moduleName).split("/")
    const [entryPoint] = getModuleOptions({
      moduleName,
      typedocOptions: customModulesOptions[moduleName],
    }).entryPoints!

    expect(readFileSync(entryPoint, "utf-8")).toMatch(
      new RegExp(`interface ${serviceName}\\b`)
    )
  })

  it("uses custom module titles", () => {
    expect(
      formatting[getServicePattern("api-key")].reflectionTitle?.suffix
    ).toBe("- API Key Module Reference")
    expect(
      formatting[getServicePattern("sales-channel")].reflectionTitle?.suffix
    ).toBe("- Sales Channel Module Reference")
  })

  it("only adds a notice to enterprise modules", () => {
    const withNotice = modules.filter((moduleName) =>
      formatting[
        getServicePattern(moduleName)
      ].reflectionDescription?.startsWith("<EnterpriseNotice")
    )

    expect(withNotice.sort()).toEqual(["audit", "rbac"])
  })

  it("only links to existing references", () => {
    const slugs = patterns
      .map(([, { frontmatterData }]) => frontmatterData?.slug)
      .filter((slug): slug is string => typeof slug === "string")
      .map((slug) => new RegExp(`^${slug.replace(/{{.+?}}/g, "[^/]+")}$`))
    const links = [
      ...JSON.stringify(formatting).matchAll(/\]\((\/references\/[^)#]+)/g),
    ].map(([, link]) => link)

    expect(links.length).toBeGreaterThan(0)
    expect(
      links.filter((link) => !slugs.some((slug) => slug.test(link)))
    ).toEqual([])
  })

  it("only links to existing files of the monorepo", () => {
    const files = [
      ...JSON.stringify(formatting).matchAll(
        /github\.com\/medusajs\/medusa\/(?:tree|blob)\/develop\/([^)#"\\]+)/g
      ),
    ].map(([, file]) => file)

    expect(files.length).toBeGreaterThan(0)
    expect(
      files.filter((file) => !existsSync(path.join(rootPathPrefix, file)))
    ).toEqual([])
  })
})

describe("allowedProjectDocuments", () => {
  it.each([
    ...modules,
    ...modules.map((name) => `${name}-models`),
    "loyalty",
    "store-credit",
    "Cart",
  ])("allows the documents of %s", (name) => {
    expect(mergerOptions).toHaveProperty(["allowedProjectDocuments", name])
  })
})
