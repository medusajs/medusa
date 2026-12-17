const {
  authenticate,
  defineMiddlewares,
  errorHandler,
  validateAndTransformBody,
} = require("@medusajs/framework/http")
const { z } = require("@medusajs/framework/zod")

const fallback = errorHandler()

exports.default = defineMiddlewares({
  errorHandler(error, req, res, next) {
    if (req.path === "/recovery" && error.type === "invalid_data") {
      return res.status(422).json({ reason: "invalid recovery input" })
    }
    return fallback(error, req, res, next)
  },
  routes: [
    {
      matcher: "/recovery",
      methods: ["POST"],
      additionalDataValidator: { id: z.enum(["fail", "retry"]) },
      middlewares: [
        validateAndTransformBody((schema) =>
          z.object({ additional_data: schema })
        ),
      ],
    },
    {
      matcher: "/exercise",
      middlewares: [
        (req, res, next) => {
          req.order = ["first"]
          next()
        },
        (req, res, next) => {
          req.order.push("second")
          next()
        },
      ],
    },
    {
      matcher: "/identity",
      middlewares: [
        authenticate("customer", ["bearer"], { allowUnregistered: true }),
      ],
    },
  ],
})
