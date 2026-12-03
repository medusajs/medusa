import { execFileSync } from "child_process"
import { mkdtempSync, realpathSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { writeCodeCache } from "../code-cache"
import {
  BUNDLE_FILE_NAME,
  CODE_CACHE_FILE_NAME,
  MAIN_FILE_NAME,
  MAIN_PARAMETERS,
} from "../constants"
import { LAUNCHER } from "../runtime/launcher"

/** Reports how the launcher loaded the main file */
const MAIN = `var sibling = require("./sibling.js");
process.stdout.write(JSON.stringify({
  command: globalThis.__MEDUSA_BUNDLE_COMMAND__.name,
  filename: __filename,
  dirname: __dirname,
  moduleFilename: module.filename,
  parent: module.parent && module.parent.filename,
  cached: require.cache[__filename] === module,
  isMain: require.main === module,
  sibling: sibling.name,
  resolved: require.resolve("./sibling.js"),
  thisIsExports: this === module.exports,
}));
`

function createBundleDir() {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "medusa-bundle-")))
  writeFileSync(path.join(dir, BUNDLE_FILE_NAME), LAUNCHER)
  writeFileSync(path.join(dir, MAIN_FILE_NAME), MAIN)
  writeFileSync(
    path.join(dir, "sibling.js"),
    `module.exports = { name: "sibling" }`
  )
  return dir
}

const launch = (dir: string) =>
  JSON.parse(
    execFileSync(process.execPath, [path.join(dir, BUNDLE_FILE_NAME)], {
      env: { ...process.env, NODE_OPTIONS: "" },
    }).toString()
  )

describe("bundle code cache", () => {
  it("writes a cache V8 accepts for the main file", () => {
    const dir = createBundleDir()
    const mainFile = path.join(dir, MAIN_FILE_NAME)
    const cacheFile = path.join(dir, CODE_CACHE_FILE_NAME)

    expect(writeCodeCache(mainFile, cacheFile)).toBeGreaterThan(0)

    // In a process started like the app's: Jest's own flags aren't the cache's
    const rejected = execFileSync(
      process.execPath,
      [
        "-e",
        `var fs = require("fs");
var compiled = require("vm").compileFunction(fs.readFileSync(process.argv[1], "utf8"), ${JSON.stringify(
          MAIN_PARAMETERS
        )}, { filename: process.argv[1], cachedData: fs.readFileSync(process.argv[2]) });
process.stdout.write(String(compiled.cachedDataRejected));`,
        mainFile,
        cacheFile,
      ],
      { env: { ...process.env, NODE_OPTIONS: "" } }
    ).toString()
    expect(rejected).toBe("false")
  })

  it("fails for a file that doesn't compile", () => {
    const dir = createBundleDir()
    const mainFile = path.join(dir, MAIN_FILE_NAME)
    writeFileSync(mainFile, "var = ;")

    expect(() =>
      writeCodeCache(mainFile, path.join(dir, CODE_CACHE_FILE_NAME))
    ).toThrow("SyntaxError")
  })

  it("loads the main file the same way with and without the cache", () => {
    const dir = createBundleDir()
    const mainFile = path.join(dir, MAIN_FILE_NAME)
    const without = launch(dir)
    expect(without).toEqual({
      command: "start",
      filename: mainFile,
      dirname: dir,
      moduleFilename: mainFile,
      parent: path.join(dir, BUNDLE_FILE_NAME),
      cached: true,
      isMain: false,
      sibling: "sibling",
      resolved: path.join(dir, "sibling.js"),
      thisIsExports: true,
    })

    writeCodeCache(mainFile, path.join(dir, CODE_CACHE_FILE_NAME))
    expect(launch(dir)).toEqual(without)
  })

  it("loads the main file when the cache is unusable", () => {
    const dir = createBundleDir()
    writeFileSync(path.join(dir, CODE_CACHE_FILE_NAME), "not a code cache")

    expect(launch(dir).sibling).toBe("sibling")
  })
})
