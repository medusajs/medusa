import { execFileSync } from "child_process"
import { statSync } from "fs"
import { MAIN_PARAMETERS } from "./constants"

/**
 * Compiles the file the way the launcher does and writes V8's code cache for
 * it. Nothing in the file is run.
 */
const COMPILE = `
var fs = require("fs");
var file = process.argv[1];
var compiled = require("vm").compileFunction(fs.readFileSync(file, "utf8"), JSON.parse(process.argv[3]), {
  filename: file,
  produceCachedData: true,
});
if (!compiled.cachedData) {
  throw new Error("V8 produced no code cache");
}
fs.writeFileSync(process.argv[2], compiled.cachedData);
`

/**
 * Writes V8's code cache for the bundle's main file and returns its size in
 * bytes.
 *
 * Parsing the whole main file takes several times its size in memory, which
 * the process then holds on to. With the cache V8 skips that parse. A cache
 * only fits the Node version, architecture and V8 flags it was made with (V8
 * ignores it otherwise), so it is made in a separate process: without the
 * build's own flags, and without the parse's memory staying in the build.
 */
export function writeCodeCache(mainFile: string, cacheFile: string): number {
  execFileSync(
    process.execPath,
    ["-e", COMPILE, mainFile, cacheFile, JSON.stringify(MAIN_PARAMETERS)],
    {
      env: { ...process.env, NODE_OPTIONS: "" },
      stdio: ["ignore", "ignore", "pipe"],
    }
  )
  return statSync(cacheFile).size
}
