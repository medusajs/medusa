const { completeCartWorkflowId } = require("@medusajs/medusa/core-flows")
const { Modules } = require("@medusajs/framework/utils")
const { memberCart } = require("../../workflows/member-cart")

exports.POST = async function POST(req, res) {
  const {
    result: [cart],
  } = await memberCart(req.scope).run({})
  // Use the same workflow-by-id path as the Store Complete Cart route.
  const engine = req.scope.resolve(Modules.WORKFLOW_ENGINE)
  const { errors } = await engine.run(completeCartWorkflowId, {
    input: { id: cart.id },
    throwOnError: false,
  })
  if (errors.length) {
    throw errors[0].error
  }
  res.sendStatus(200)
}
