const { createCartsStep } = require("@medusajs/medusa/core-flows")
const {
  createWorkflow,
  WorkflowResponse,
} = require("@medusajs/framework/workflows-sdk")

// A free item lets checkout reach validation without a payment provider.
exports.memberCart = createWorkflow("fixture-member-cart", function () {
  const carts = createCartsStep([
    {
      currency_code: "usd",
      email: "guest@fixture.test",
      metadata: { required_tier: "gold" },
      items: [
        {
          title: "Member sample",
          quantity: 1,
          unit_price: 0,
          requires_shipping: false,
        },
      ],
    },
  ])
  return new WorkflowResponse(carts)
})
