const fs = require("node:fs")
const path = require("node:path")

exports.stylesheet = fs.readFileSync(path.join(__dirname, "theme.css"), "utf8")
