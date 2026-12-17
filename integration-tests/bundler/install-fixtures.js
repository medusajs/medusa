const fs = require("node:fs")
const path = require("node:path")

// Compile outside node_modules and install only the published files.
exports.installRewards = async function installRewards(project) {
  const { Compiler } = require("@medusajs/framework/build-tools")
  const source = path.join(project, "rewards-plugin")
  fs.cpSync(path.join(__dirname, "rewards-plugin"), source, { recursive: true })
  const compiler = new Compiler(source, console)
  const config = await compiler.loadTSConfigFile()
  if (!config || !(await compiler.buildPluginBackend(config))) {
    throw new Error("Could not compile fixture-rewards")
  }
  const target = path.join(project, "node_modules/fixture-rewards")
  fs.mkdirSync(target)
  for (const file of ["package.json", ".medusa"]) {
    fs.renameSync(path.join(source, file), path.join(target, file))
  }
  fs.rmSync(source, { recursive: true })
}
