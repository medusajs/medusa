const fs = require("node:fs")

exports.default = async function migrateApp() {
  fs.appendFileSync(process.env.MIGRATION_LOG, "app\n")
}
