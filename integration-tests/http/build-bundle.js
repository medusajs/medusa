// Builds this app as a bundle (`medusa build --bundle`), to run the suites
// against it (see `MEDUSA_TEST_BUNDLE` in packages/medusa-test-utils). The app
// isn't laid out like a Medusa project (its config loads from `dist`, built
// from `src`), so it is staged in `.medusa/app` with a project layout first.
// Run `yarn build` first. The bundle ends up in `.medusa/app/.medusa/server`.
const { execFileSync } = require("child_process")
const fs = require("fs")
const path = require("path")

const stage = path.join(__dirname, ".medusa", "app")
fs.rmSync(stage, { recursive: true, force: true })
fs.mkdirSync(stage, { recursive: true })
for (const entry of ["src", "dist", "medusa-config.js"]) {
  fs.cpSync(path.join(__dirname, entry), path.join(stage, entry), {
    recursive: true,
  })
}
// A project needs a package.json. The staged copy matches the repo's
// workspace globs, so it gets its own name and no scripts for `yarn build`
// at the root to run.
fs.writeFileSync(
  path.join(stage, "package.json"),
  JSON.stringify({
    ...require("./package.json"),
    name: "integration-tests-http-bundle",
    scripts: {},
  })
)
fs.writeFileSync(
  path.join(stage, "tsconfig.json"),
  JSON.stringify({
    extends: "../../../../_tsconfig.base.json",
    compilerOptions: { rootDir: ".", outDir: ".medusa/server" },
    include: ["src", "dist", "medusa-config.js"],
    exclude: ["node_modules"],
  })
)

execFileSync(
  process.execPath,
  [require.resolve("@medusajs/cli/cli.js"), "build", "--bundle"],
  {
    cwd: stage,
    stdio: "inherit",
    // The suites' sources are large: type checking them to run the CLI is slow
    env: { ...process.env, TS_NODE_TRANSPILE_ONLY: "true" },
  }
)
// The build copies package.json into its output, which matches the workspace
// globs too: two packages with one name break `yarn build` at the root.
const outputPackage = path.join(stage, ".medusa", "server", "package.json")
fs.writeFileSync(
  outputPackage,
  JSON.stringify({
    ...JSON.parse(fs.readFileSync(outputPackage, "utf8")),
    name: "integration-tests-http-bundle-output",
  })
)

console.log(
  `Bundle: ${path.join(stage, ".medusa", "server")}\nRun suites with MEDUSA_TEST_BUNDLE set to it.`
)
