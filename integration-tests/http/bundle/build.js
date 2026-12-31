const fs = require("node:fs")
const path = require("node:path")
const { bundleBackend } = require("@medusajs/bundler")
const medusaDist = path.dirname(require.resolve("@medusajs/medusa"))
const { collectBuildManifest } = require(
  path.join(medusaDist, "commands/utils/bundle/collect")
)

// The HTTP workspace builds its providers and routes into dist. Alternate
// apps under __fixtures__ are normally compiled on demand by Jest.
function stageApp(directory, outDir, fixture) {
  const copy = (src, dest) => fs.cpSync(src, dest, { recursive: true })
  fs.mkdirSync(outDir, { recursive: true })
  fs.mkdirSync(path.join(directory, "node_modules"))
  fs.writeFileSync(path.join(directory, "tsconfig.json"), "{}")
  for (const dir of [directory, outDir]) {
    copy("package.json", path.join(dir, "package.json"))
  }
  if (!fixture) {
    copy("medusa-config.js", path.join(outDir, "medusa-config.js"))
    copy("dist", path.join(outDir, "dist"))
    copy("dist/api", path.join(outDir, "src/api"))
    return
  }

  const ts = require("typescript")
  const source = path.join("__fixtures__", fixture)
  for (const file of fs.globSync("**/*.{js,ts}", { cwd: source })) {
    const target = path.join(outDir, file.replace(/\.ts$/, ".js"))
    fs.mkdirSync(path.dirname(target), { recursive: true })
    const code = fs.readFileSync(path.join(source, file), "utf8")
    fs.writeFileSync(
      target,
      file.endsWith(".js")
        ? code
        : ts.transpileModule(code, {
            compilerOptions: {
              target: ts.ScriptTarget.ES2021,
              module: ts.ModuleKind.Node16,
              experimentalDecorators: true,
            },
          }).outputText
    )
  }
  if (fixture === "auth-mfa-verification") {
    copy("dist", path.join(directory, "dist"))
  }
}

async function build(name) {
  const fixture = name === "default" ? undefined : name
  const directory = path.resolve("../../.http-bundles", name)
  fs.rmSync(directory, { recursive: true, force: true })
  const outDir = path.join(directory, ".medusa/server")
  stageApp(directory, outDir, fixture)
  await bundleBackend({
    directory,
    outDir,
    medusaDist,
    logger: { ...console, debug: () => {} },
    collect: () => collectBuildManifest(outDir),
  })
}

process.chdir(path.resolve(__dirname, ".."))
// collectBuildManifest forks Node with the parent's execArgv, outside Jest.
process.execArgv.push("--require", require.resolve("./collect-setup"))
require("dotenv").config({ path: "../.env.test", quiet: true })
// Collect the union of optional modules once. The original medusa-config
// still decides which ones to enable when each suite starts.
Object.assign(process.env, {
  ENABLE_AUDIT_MODULE: "true",
  ENABLE_INDEX_MODULE: "true",
  ENABLE_RBAC_MODULE: "true",
  MEDUSA_FF_CACHING: "true",
})
const apps = [
  "default",
  ...fs
    .globSync("*/medusa-config.{js,ts}", { cwd: "__fixtures__" })
    .map((file) => path.dirname(file)),
]
async function worker() {
  while (apps.length) {
    const name = apps.shift()
    console.log(`Building HTTP app: ${name}`)
    await build(name)
  }
}
Promise.all([worker(), worker()]).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
