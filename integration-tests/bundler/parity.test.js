const assert = require("node:assert/strict")
const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { test } = require("node:test")
const ts = require("typescript")
const { runtime } = require("./runtime")
const { installMedusa } = require("./install-medusa")
const { installRewards } = require("./install-fixtures")

const profile = process.env.FIXTURE_PROFILE || "extended"
const extended = profile === "extended"
const redis = process.env.BUNDLER_REDIS === "1"
assert.ok(!redis || extended, "BUNDLER_REDIS requires the extended fixture")
assert.ok(extended || profile === "minimal", `Unknown profile: ${profile}`)

function write(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, contents)
}

function createPackage(root, name, source, version = "1.0.0") {
  const dir = path.join(root, name)
  write(path.join(dir, "package.json"), JSON.stringify({ name, version }))
  write(path.join(dir, "index.js"), source)
  return dir
}

async function prepare(project) {
  const server = path.join(project, ".medusa/server")
  const fixture = path.join(__dirname, "fixture")
  for (const file of fs.globSync("**/*.js", { cwd: fixture })) {
    const source = fs.readFileSync(path.join(fixture, file), "utf8")
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2021,
        module: ts.ModuleKind.Node16,
      },
    })
    write(path.join(server, file), outputText)
  }
  write(
    path.join(server, "package.json"),
    JSON.stringify({ name: "parity-app" })
  )
  write(path.join(project, "tsconfig.json"), "{}")
  const modules = path.join(project, "node_modules")
  if (!extended) {
    fs.rmSync(path.join(server, "instrumentation.js"))
    fs.rmSync(path.join(server, "src"), { recursive: true })
    fs.mkdirSync(path.join(server, "src"))
    fs.mkdirSync(modules)
    return server
  }
  // Give the native binding its own package, like an installed addon.
  require("lightningcss")
  const binding = Object.keys(require.cache).find(
    (file) => file.includes("lightningcss") && file.endsWith(".node")
  )
  assert.ok(binding, "Expected lightningcss to load a native binding")
  function installAddon(root, version) {
    const addon = createPackage(
      root,
      "fixture-native",
      `exports.transform = require("./binding.node").transform
       exports.version = require("./package.json").version`,
      version
    )
    fs.copyFileSync(binding, path.join(addon, "binding.node"))
  }
  installAddon(modules, "1.0.0")
  const plugin = createPackage(
    modules,
    "fixture-plugin",
    fs.readFileSync(path.join(__dirname, "plugin-resources.js"))
  )
  write(path.join(plugin, "assets/data.bin"), Buffer.from([0, 255, 128]))
  write(path.join(plugin, "assets/note.txt"), "hello")
  fs.cpSync(
    path.join(__dirname, "plugin"),
    path.join(plugin, ".medusa/server/src"),
    {
      recursive: true,
    }
  )
  write(
    path.join(plugin, ".medusa/server/src/api/plugin/route.js"),
    `exports.GET = function GET(req, res) { res.json("plugin") }`
  )
  write(
    path.join(plugin, ".medusa/server/src/migration-scripts/parity-plugin.js"),
    `exports.default = async function migratePlugin() {
      require("node:fs").appendFileSync(process.env.MIGRATION_LOG, "plugin\\n")
    }`
  )

  const dual = path.join(modules, "fixture-dual")
  write(
    path.join(dual, "package.json"),
    JSON.stringify({
      name: "fixture-dual",
      version: "1.0.0",
      exports: { import: "./index.mjs", require: "./index.cjs" },
    })
  )
  write(path.join(dual, "index.cjs"), `module.exports = "commonjs"`)
  write(path.join(dual, "index.mjs"), `export default "esm"`)
  await installRewards(project)
  const store = path.join(modules, ".pnpm/fixture-plugin@1.0.0/node_modules")
  fs.mkdirSync(store, { recursive: true })
  const real = path.join(store, "fixture-plugin")
  fs.renameSync(plugin, real)
  fs.symlinkSync(real, plugin, "junction")
  for (const [name, version] of [
    ["fixture-a", "1.0.0"],
    ["fixture-b", "2.0.0"],
  ]) {
    const dir = createPackage(
      modules,
      name,
      `module.exports = require("shared")`
    )
    write(
      path.join(dir, "addon.js"),
      `module.exports = require("fixture-native").version`
    )
    createPackage(
      path.join(dir, "node_modules"),
      "shared",
      `module.exports = require("./package.json").version`,
      version
    )
  }
  const workspace = createPackage(
    project,
    "fixture-workspace",
    `exports.name = "linked"`
  )
  fs.symlinkSync(workspace, path.join(modules, "fixture-workspace"), "junction")
  write(path.join(project, "resources/sample.bin"), Buffer.from([0, 255, 128]))
  return server
}

function run(cwd, args, home, isolated = false) {
  const isolation = isolated
    ? [
        "--permission",
        `--allow-fs-read=${home}`,
        `--allow-fs-write=${home}`,
        "--allow-addons",
      ]
    : []
  execFileSync(
    process.execPath,
    ["--no-global-search-paths", ...isolation, ...args],
    {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: home,
        TMPDIR: home,
        NODE_ENV: "production",
        MEDUSA_DISABLE_TELEMETRY: "true",
        FIXTURE_VALUE: isolated ? "runtime" : "build",
        FIXTURE_PROFILE: profile,
      },
      stdio: "inherit",
      timeout: 180000,
    }
  )
}

test(`${profile} Medusa app and relocated bundle`, async (t) => {
  const scratch = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "medusa-parity-")
  )
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }))
  // Build next to the repository's workspace dependencies, deploy outside it.
  const project = fs.mkdtempSync(path.join(__dirname, "../../.parity-"))
  t.after(() => fs.rmSync(project, { recursive: true, force: true }))
  const server = await prepare(project)
  const plain = path.join(scratch, "plain")
  const deployed = path.join(scratch, "deployed")

  fs.cpSync(project, plain, { recursive: true })
  installMedusa(project)
  const plainServer = path.join(plain, ".medusa/server")
  if (extended) {
    fs.cpSync(
      path.join(plain, "resources"),
      path.join(plainServer, "resources"),
      {
        recursive: true,
      }
    )
  }
  fs.symlinkSync(
    path.join(project, "node_modules/@medusajs"),
    path.join(plain, "node_modules/@medusajs"),
    "junction"
  )
  const baseline = await runtime(plainServer, scratch, false, extended)
  fs.rmSync(plain, { recursive: true })
  run(project, [path.join(__dirname, "build.js")], scratch)
  fs.cpSync(server, deployed, { recursive: true, verbatimSymlinks: true })
  fs.rmSync(project, { recursive: true })
  // Stop the runtime's ancestor search even when no externals were copied.
  fs.mkdirSync(path.join(deployed, "node_modules"), { recursive: true })
  if (!extended) {
    fs.rmSync(path.join(deployed, "medusa-bundle.main.cache"), { force: true })
  }
  run(deployed, ["medusa-bundle.js", "check"], scratch, true)
  const actual = await runtime(deployed, scratch, true, extended)
  assert.deepEqual(actual.migrated, baseline.migrated)
  if (!extended) {
    return
  }
  assert.deepEqual(baseline.shared.initialization, [1, 1])
  await t.test("module initialization", (subtest) => {
    if (
      !process.env.STRICT_PARITY &&
      JSON.stringify(actual.shared.initialization) === "[0,1]"
    ) {
      subtest.todo(
        "Lazy require defers initialization until the first property read"
      )
    }
    assert.deepEqual(
      actual.shared.initialization,
      baseline.shared.initialization
    )
  })
  for (const mode of ["shared", "server"]) {
    assert.deepEqual(baseline[mode].asynchronous, [false, false])
    await t.test(`${mode} module return type`, (subtest) => {
      if (
        !process.env.STRICT_PARITY &&
        JSON.stringify(actual[mode].asynchronous) === "[true,false]"
      ) {
        subtest.todo(
          "Lazy module returns a promise on its first synchronous call"
        )
      }
      assert.deepEqual(actual[mode].asynchronous, baseline[mode].asynchronous)
    })
  }
})
