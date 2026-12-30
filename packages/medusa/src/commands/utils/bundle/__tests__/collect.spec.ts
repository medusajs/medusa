import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { cliLoaders } from "../collect"

function createProject(packages: Record<string, Record<string, string>>) {
  const directory = realpathSync(
    mkdtempSync(path.join(tmpdir(), "medusa-collect-"))
  )
  for (const [name, files] of Object.entries(packages)) {
    for (const [file, content] of Object.entries(files)) {
      const target = path.join(directory, "node_modules", name, file)
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
  }
  return directory
}

const pkg = (name: string, version = "1.0.0") =>
  JSON.stringify({ name, version, main: "index.js" })

const tsNode = {
  "package.json": pkg("ts-node"),
  "index.js": "",
  "register/index.js": "",
}
const tsconfigPaths = {
  "package.json": pkg("tsconfig-paths"),
  "index.js": "",
  "register.js": "",
}
const typescript = (version: string) => ({
  "package.json": pkg("typescript", version),
  "index.js": `module.exports = { version: ${JSON.stringify(version)} }`,
})

describe("cliLoaders", () => {
  it("registers ts-node and tsconfig-paths as the CLI does", () => {
    const directory = createProject({
      "ts-node": tsNode,
      "tsconfig-paths": tsconfigPaths,
      typescript: typescript("5.8.3"),
    })

    expect(cliLoaders(directory)).toEqual({
      execArgv: [
        "-r",
        path.join(directory, "node_modules/ts-node/register/index.js"),
        "-r",
        path.join(directory, "node_modules/tsconfig-paths/register.js"),
      ],
      env: {},
    })
  })

  it("points ts-node at the TypeScript 6 compiler next to TypeScript 7", () => {
    const directory = createProject({
      "ts-node": tsNode,
      typescript: typescript("7.0.2"),
      "@typescript/typescript6": {
        "package.json": pkg("@typescript/typescript6", "6.0.2"),
        "index.js": "",
      },
    })

    const { execArgv, env } = cliLoaders(directory)

    expect(execArgv.slice(0, 2)).toEqual([
      "-r",
      path.join(directory, "node_modules/ts-node/register/index.js"),
    ])
    expect(env).toEqual({
      TS_NODE_COMPILER: path.join(
        directory,
        "node_modules/@typescript/typescript6/index.js"
      ),
    })
  })

  it("registers nothing when ts-node has no compiler to use", () => {
    const withoutCompiler = createProject({
      "ts-node": tsNode,
      typescript: typescript("7.0.2"),
    })
    expect(cliLoaders(withoutCompiler).execArgv).toEqual([])

    const withoutTypeScript = createProject({ "ts-node": tsNode })
    expect(cliLoaders(withoutTypeScript).execArgv).toEqual([])
  })
})
