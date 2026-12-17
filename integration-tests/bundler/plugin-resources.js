const fs = require("node:fs")
const path = require("node:path")
const { promisify } = require("node:util")

// The collector records these reads as plugin assets. At runtime discover the
// same resources by name, through the filesystem installed by the launcher.
const dir = path.join(__dirname, "assets")
if (process.env.FIXTURE_VALUE === "build") {
  for (const name of fs.readdirSync(dir)) {
    fs.readFileSync(path.join(dir, name))
  }
}

exports.inspect = async function inspect() {
  const children = await fs.promises.readdir(dir, { withFileTypes: true })
  const names = children
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort()
  const binary = path.join(dir, names[0])
  const text = path.join(dir, names[1])
  let missing
  try {
    missing =
      fs.statSync(path.join(dir, "absent"), { throwIfNoEntry: false }) ===
      undefined
  } catch (error) {
    missing = error.code
  }
  return {
    names,
    text: await promisify(fs.readFile)(text, "utf8"),
    bytes: (await fs.promises.readFile(binary)).toString("hex"),
    encoding: fs.readFileSync(text, "base64"),
    size: fs.statSync(binary).size,
    missing,
  }
}
