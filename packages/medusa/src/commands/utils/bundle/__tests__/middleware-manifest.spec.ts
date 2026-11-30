import { z } from "@medusajs/framework/zod"
import { describeMiddlewareFile } from "../middleware-manifest"

const middleware = (req, res, next) => next()
const errorMiddleware = (err, req, res, next) => next(err)

describe("describeMiddlewareFile", () => {
  it("records each route's registration data", () => {
    expect(
      describeMiddlewareFile({
        routes: [
          { matcher: "/x", middlewares: [middleware] },
          {
            matcher: /^\/y/i,
            methods: ["POST"],
            bodyParser: { sizeLimit: "1mb" },
            policies: [{ resource: "product", operation: "read" }],
            middlewares: [errorMiddleware, middleware],
          },
        ],
      })
    ).toEqual({
      entry: {
        routes: [
          { matcher: "/x", middlewareArity: [3] },
          {
            matcher: { regexp: "^\\/y", flags: "i" },
            methods: ["POST"],
            bodyParser: { sizeLimit: "1mb" },
            policies: [{ resource: "product", operation: "read" }],
            middlewareArity: [4, 3],
          },
        ],
      },
    })
  })

  it("records settings that can't be serialized by presence, and plain ones as they are", () => {
    expect(
      describeMiddlewareFile({
        errorHandler: errorMiddleware,
        audit: { namespaces: ["/v1"] },
        routes: [
          {
            matcher: "/x",
            methods: ["POST"],
            additionalDataValidator: { brand: z.string() },
            audit: { action: "x.create", resource: () => undefined },
            middlewares: [],
          },
          { matcher: "/y", audit: false },
          { matcher: "/z", audit: true },
        ],
      })
    ).toEqual({
      entry: {
        errorHandler: true,
        auditNamespaces: ["/v1"],
        routes: [
          {
            matcher: "/x",
            methods: ["POST"],
            middlewareArity: [],
            additionalDataValidator: true,
            audit: "deferred",
          },
          { matcher: "/y", middlewareArity: [], audit: false },
          { matcher: "/z", middlewareArity: [], audit: true },
        ],
      },
    })
  })

  it("keeps files it can't describe loading at boot", () => {
    expect(describeMiddlewareFile(undefined)).toEqual({
      kept: "middlewares: no default export",
    })
    expect(
      describeMiddlewareFile({ audit: { namespaces: "/v1" }, routes: [] })
    ).toEqual({ kept: "middlewares: audit.namespaces isn't a list of paths" })
    expect(
      describeMiddlewareFile({
        routes: [{ matcher: "/x", bodyParser: { sizeLimit: BigInt(1) } }],
      })
    ).toEqual({ kept: "middlewares: route config isn't plain data" })
  })
})
