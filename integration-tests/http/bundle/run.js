const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { once } = require("node:events")
const path = require("node:path")

async function main() {
  process.chdir(path.resolve(__dirname, ".."))
  const jest = [
    require.resolve("jest/bin/jest"),
    "--watchman=false",
    "--runInBand",
  ]
  const args = process.argv.slice(2)
  const workers = Number(
    args.find((arg) => arg.startsWith("--maxWorkers="))?.split("=")[1] || 2
  )
  assert.ok(Number.isInteger(workers) && workers > 0)
  const specs = JSON.parse(
    execFileSync(
      process.execPath,
      [
        ...jest,
        "--listTests",
        "--json",
        ...args.filter((arg) => !arg.startsWith("--maxWorkers=")),
      ],
      { encoding: "utf8" }
    )
  )
  assert.ok(specs.length, "No HTTP specs selected")
  const cache = path.resolve("../../.http-bundles")
  // Node's loader is patched for the lifetime of the process. A fresh VM
  // within a reused Jest worker is insufficient.
  async function worker(_, index) {
    while (specs.length) {
      const spec = specs.shift()
      console.log(`Running ${path.relative(process.cwd(), spec)}`)
      const child = spawn(
        process.execPath,
        [...jest, "--silent", "--forceExit", "--runTestsByPath", spec],
        {
          stdio: "inherit",
          env: { ...process.env, HTTP_BUNDLE: cache, CHUNK: String(index + 1) },
        }
      )
      const [status] = await once(child, "close")
      if (status !== 0) {
        console.error(`Failed: ${spec}`)
        process.exitCode = 1
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(workers, specs.length) }, worker)
  )
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
