const { exampleWorkflow } = require("../../workflows/example")
const { FeatureFlag } = require("@medusajs/framework/utils")

exports.GET = async function GET(req, res) {
  const { result } = await exampleWorkflow(req.scope).run({
    input: { id: req.query.id },
  })
  res.json({
    order: req.order,
    result,
    enabled: FeatureFlag.isFeatureEnabled("parity"),
  })
}
