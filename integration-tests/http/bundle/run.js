const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { once } = require("node:events")
const fs = require("node:fs")
const path = require("node:path")
const build = require("./build")

const http = path.resolve(__dirname, "..")
const jestBin = require.resolve("jest/bin/jest")

// Group before Jest imports any Medusa code: importing unbundled workflows
// first would register them twice. Reuse the build across matching specs.
function groupsFor(files) {
  const groups = new Map()
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8")
    const fixture = text.match(
      /(?:cwd|medusaConfigFile):\s*path.join\(\s*__dirname,\s*"[^"]*__fixtures__\/([\w-]+)"/
    )?.[1]
    assert.equal(Boolean(fixture), /\b(cwd|medusaConfigFile):/.test(text), file)
    const env = {}
    for (const [, flag] of text.matchAll(
      /^process\.env\.(ENABLE_\w+_MODULE|MEDUSA_FF_CACHING) = "true"/gm
    )) {
      env[flag] = "true"
    }
    if (text.includes("CUSTOM_FF: true")) {
      env.CUSTOM_FF = "true"
    }
    const key = [fixture || "default", ...Object.keys(env).sort()].join("-")
    if (!groups.has(key)) {
      groups.set(key, { key, fixture, env, specs: [] })
    }
    groups.get(key).specs.push(file)
  }
  return groups.values()
}

async function main() {
  process.chdir(http)
  require("dotenv").config({ path: "../.env.test", quiet: true })
  const args = process.argv.slice(2)
  const workers = Number(
    args.find((arg) => arg.startsWith("--maxWorkers="))?.split("=")[1] || 2
  )
  assert.ok(Number.isInteger(workers) && workers > 0)
  // Let Jest handle filtering and sharding exactly as in the plain run.
  const files = JSON.parse(
    execFileSync(
      process.execPath,
      [
        jestBin,
        "--listTests",
        "--watchman=false",
        "--json",
        "--runInBand",
        ...args.filter((arg) => !arg.startsWith("--maxWorkers=")),
      ],
      { encoding: "utf8" }
    )
  )
  assert.ok(files.length, "No HTTP specs selected")
  const base = process.env
  for (const { key, fixture, env, specs } of groupsFor(files)) {
    console.log(`Building ${key} for ${specs.length} spec(s)`)
    const directory = fs.mkdtempSync(path.resolve(http, "../../.http-bundle-"))
    try {
      process.env = { ...base, ...env }
      const bundle = await build(directory, fixture)
      // The launcher patches Node's loader for the process lifetime.
      async function worker(_, index) {
        while (specs.length && !process.exitCode) {
          const spec = specs.shift()
          console.log(`Running ${path.relative(http, spec)}`)
          const child = spawn(
            process.execPath,
            [
              jestBin,
              "--silent",
              "--watchman=false",
              "--runInBand",
              "--forceExit",
              "--runTestsByPath",
              spec,
            ],
            {
              stdio: "inherit",
              env: {
                ...process.env,
                HTTP_BUNDLE: bundle,
                HTTP_FIXTURE: fixture,
                CHUNK: String(index + 1),
              },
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
      if (process.exitCode) {
        return
      }
    } finally {
      process.env = base
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
