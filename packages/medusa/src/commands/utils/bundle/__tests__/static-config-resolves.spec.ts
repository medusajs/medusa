import { findLiteralResolves } from "../static-config-resolves"

describe("findLiteralResolves", () => {
  it("finds a provider inside a conditional spread", () => {
    const source = `
      module.exports = defineConfig({
        modules: [
          {
            resolve: "@medusajs/medusa/payment",
            options: {
              providers: [
                ...(process.env.STRIPE_API_KEY
                  ? [{ resolve: "@medusajs/medusa/payment-stripe", id: "stripe" }]
                  : []),
              ],
            },
          },
        ],
      })
    `
    expect(findLiteralResolves(source)).toEqual([
      "@medusajs/medusa/payment",
      "@medusajs/medusa/payment-stripe",
    ])
  })

  it("finds plugins and nested providers", () => {
    const source = `
      plugins: [{ resolve: "@alphabite/medusa-paypal", options: {} }],
      modules: [{ resolve: "x", options: { providers: [{ resolve: "@alphabite/medusa-paypal/providers/paypal" }] } }]
    `
    expect(findLiteralResolves(source)).toEqual([
      "@alphabite/medusa-paypal",
      "x",
      "@alphabite/medusa-paypal/providers/paypal",
    ])
  })

  it("accepts single, double and backtick quotes", () => {
    expect(
      findLiteralResolves(
        `a = { resolve: 'one' }; b = { resolve: "two" }; c = { resolve: \`three\` }`
      )
    ).toEqual(["one", "two", "three"])
  })

  it("accepts a quoted resolve key", () => {
    expect(
      findLiteralResolves(`{ "resolve": "one" }, { 'resolve' : 'two' }`)
    ).toEqual(["one", "two"])
  })

  it("ignores template literals with interpolation", () => {
    expect(findLiteralResolves("{ resolve: `@scope/${name}` }")).toEqual([])
  })

  it("ignores values that aren't literals", () => {
    expect(
      findLiteralResolves(
        `{ resolve: someVar }, { resolve: "a" + b }, { resolve: require.resolve("x") }`
      )
    ).toEqual([])
  })

  it("ignores relative and absolute paths", () => {
    expect(
      findLiteralResolves(
        `{ resolve: "./src/modules/x" }, { resolve: "../y" }, { resolve: "/abs/z" }`
      )
    ).toEqual([])
  })

  it("ignores other properties and member access named resolve", () => {
    expect(
      findLiteralResolves(
        `const a = { unresolve: "x", resolver: "y" }; promise.resolve("z"); obj.resolve = "w"`
      )
    ).toEqual([])
  })

  it("lists each specifier once", () => {
    expect(
      findLiteralResolves(
        `{ resolve: "a" }, { resolve: "a" }, { resolve: "b" }`
      )
    ).toEqual(["a", "b"])
  })
})
