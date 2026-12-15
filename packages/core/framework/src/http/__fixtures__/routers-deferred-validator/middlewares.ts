import { z } from "../../../deps/zod"
import { defineMiddlewares } from "../../utils/define-middlewares"

export default defineMiddlewares({
  routes: [
    {
      methods: ["POST"],
      matcher: "/things",
      additionalDataValidator: {
        brand: z.string(),
      },
    },
  ],
})
