import { defineMiddlewares } from "@medusajs/framework/http"
import type { RewardsService } from "../modules/rewards"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/plugin",
      methods: ["GET"],
      middlewares: [
        async (req, res, next) => {
          const rewards = req.scope.resolve<RewardsService>("rewards")
          res.setHeader("x-points-per-unit", await rewards.points(1))
          next()
        },
      ],
    },
  ],
})
