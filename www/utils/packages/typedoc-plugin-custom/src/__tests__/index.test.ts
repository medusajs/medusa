import { Application } from "typedoc"
import { describe, expect, it } from "vitest"
import { load } from "../index.js"

describe("plugin", () => {
  it("registers the options of all plugins", async () => {
    const app = await Application.bootstrap({ logLevel: "None" })
    load(app)
    const names = app.options.getDeclarations().map(({ name }) => name)

    expect(names).toEqual(
      expect.arrayContaining([
        "checkVariables",
        "customNamespaceNamePrefix",
        "customParentNamespace",
        "diagramAddToFile",
        "diagramDMLAddToFile",
        "enableEventsResolver",
        "enableInternalResolve",
        "enablePathNamespaceGenerator",
        "eslintPathName",
        "frontmatterData",
        "generateCustomNamespaces",
        "generateDMLsDiagram",
        "generateModelsDiagram",
        "generatePathNamespaces",
        "ignoreApi",
        "internalModule",
        "normalizeDmlTypes",
        "pagesPattern",
        "parentIgnore",
        "pluginsResolvePath",
        "resolveDmlRelations",
      ])
    )
  })
})
