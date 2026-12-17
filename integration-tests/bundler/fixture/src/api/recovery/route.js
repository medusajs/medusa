const { history, recoveryWorkflow } = require("../../workflows/recovery")

exports.POST = async function POST(req, res) {
  const { result, errors } = await recoveryWorkflow(req.scope).run({
    input: { id: req.validatedBody.additional_data.id },
    throwOnError: false,
  })
  res.json({ history, failed: errors.length > 0, result })
}
