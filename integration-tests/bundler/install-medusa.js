const fs = require("node:fs")
const path = require("node:path")

// Workspace links resolve to absolute checkout paths. For deployment tests
// stage the runtime files as an app would receive them from npm instead.
exports.installMedusa = function installMedusa(project) {
  const scope = path.resolve(__dirname, "../../node_modules/@medusajs")
  for (const name of fs.readdirSync(scope)) {
    const root = fs.realpathSync(path.join(scope, name))
    const output = fs.existsSync(path.join(root, ".medusa/server/src"))
      ? ".medusa/server"
      : "dist"
    if (
      !root.includes(`${path.sep}packages${path.sep}`) ||
      !fs.existsSync(path.join(root, output)) ||
      name === "dashboard"
    ) {
      continue
    }
    const installed = path.join(project, "node_modules/@medusajs", name)
    fs.mkdirSync(installed, { recursive: true })
    fs.copyFileSync(
      path.join(root, "package.json"),
      path.join(installed, "package.json")
    )
    fs.cpSync(path.join(root, output), path.join(installed, output), {
      recursive: true,
      filter: (file) =>
        !/(\.map|\.d\.ts|__tests__|__fixtures__|__mocks__)$/.test(file),
    })
    const nested = path.join(root, "node_modules")
    if (fs.existsSync(nested)) {
      fs.symlinkSync(nested, path.join(installed, "node_modules"), "junction")
    }
  }
}
