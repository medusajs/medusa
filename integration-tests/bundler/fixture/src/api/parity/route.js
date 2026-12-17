const { probe } = require("../../probe")

exports.GET = async function GET(req, res) {
  const { name } = await import("../../cycle-a.js")
  const esm = await import("fixture-dual")
  res.json({
    ...probe(req.query.resource),
    dynamicImport: name,
    conditionalExports: [require("fixture-dual"), esm.default],
  })
}
