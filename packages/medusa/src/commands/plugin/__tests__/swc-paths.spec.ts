import path from "path"
import { getSwcPathsConfig } from "../swc-paths"

describe("getSwcPathsConfig", () => {
  const directory = path.resolve("/plugin")

  it("forwards tsconfig paths and resolves baseUrl", () => {
    expect(
      getSwcPathsConfig(
        { baseUrl: ".", paths: { "@models/*": ["src/models/*"] } },
        directory
      )
    ).toEqual({ baseUrl: directory, paths: { "@models/*": ["src/models/*"] } })
  })

  it("resolves a relative baseUrl against the plugin directory", () => {
    expect(getSwcPathsConfig({ baseUrl: "src" }, directory)).toEqual({
      baseUrl: path.join(directory, "src"),
    })
  })

  it("uses pathsBasePath when baseUrl is not defined", () => {
    expect(
      getSwcPathsConfig(
        { paths: { "@/*": ["./src/*"] }, pathsBasePath: "/plugin" },
        directory
      )
    ).toEqual({ baseUrl: "/plugin", paths: { "@/*": ["./src/*"] } })
  })

  it("falls back to the plugin directory and omits empty paths", () => {
    expect(getSwcPathsConfig({ paths: {} }, directory)).toEqual({
      baseUrl: directory,
    })
  })
})
