const { inspect } = require("fixture-plugin")

exports.GET = async function GET(req, res) {
  res.json(await inspect())
}
