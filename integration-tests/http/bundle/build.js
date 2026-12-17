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

module.exports = async function build(directory, fixture) {
  const outDir = path.join(directory, ".medusa/server")
  stageApp(directory, outDir, fixture)
  await bundleBackend({
    directory,
    outDir,
    medusaDist,
    logger: { ...console, debug: () => {} },
    collect: async () => {
      // The collection child runs outside Jest. Supply the same license as
      // setup-env.js and the job spy used by the feature-flag fixture.
      const config = path.join(outDir, "medusa-config.js")
      const original = fs.readFileSync(config, "utf8")
      const setup = [
        `require("@medusajs/test-utils/dist/license").setTestLicense(["rbac","auth-oidc","audit"])`,
        ...(fixture === "feature-flag"
          ? [`globalThis.jest = require("jest-mock")`]
          : []),
      ]
      try {
        fs.writeFileSync(config, `${setup.join(";\n")};\n${original}`)
        return await collectBuildManifest(outDir)
      } finally {
        fs.writeFileSync(config, original)
      }
    },
  })
  return path.join(outDir, "medusa-bundle.main.js")
}
