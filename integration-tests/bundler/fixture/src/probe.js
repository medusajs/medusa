const fs = require("node:fs")
const path = require("node:path")
const initialized = require("./initialize")
const beforeAccess = globalThis.fixtureInitializations || 0

exports.probe = function (resource) {
  const moduleName = "./modules/example"
  const Service = require(moduleName).default.service
  const css = require("fixture-native").transform({
    filename: "fixture.css",
    code: Buffer.from("body { color: red; }"),
    minify: true,
  })

  return {
    environment: new Service().value(),
    resource: fs.readFileSync(
      path.join(process.cwd(), "resources", resource),
      "hex"
    ),
    initialization: [beforeAccess, initialized.count],
    circular: require("./cycle-a").result,
    versions: [require("fixture-a"), require("fixture-b")],
    workspace: require("fixture-workspace").name,
    native: css.code.toString(),
    nativeVersions: [require("fixture-a/addon"), require("fixture-b/addon")],
  }
}
