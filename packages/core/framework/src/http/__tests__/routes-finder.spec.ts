import { RoutesFinder } from "../routes-finder"

describe("RoutesFinder", () => {
  const routesFinder = new RoutesFinder([
    { matcher: "/store/custom/*", methods: ["POST"] },
    { matcher: "/admin/products/{*splat}", methods: ["POST"] },
    { matcher: "/admin/custom*", methods: ["POST"] },
  ])

  it("should match the subpaths of a bare wildcard matcher", () => {
    expect(routesFinder.find("/store/custom/", "POST")?.matcher).toBe(
      "/store/custom/*"
    )
    expect(routesFinder.find("/store/custom/a/b", "POST")?.matcher).toBe(
      "/store/custom/*"
    )
  })

  it("should not match the parent or sibling paths of a bare wildcard matcher", () => {
    expect(routesFinder.find("/store/custom", "POST")).toBeNull()
    expect(routesFinder.find("/store/custom-other", "POST")).toBeNull()
  })

  it("should match Express 5 wildcard matchers", () => {
    expect(routesFinder.find("/admin/products/prod_1", "POST")?.matcher).toBe(
      "/admin/products/{*splat}"
    )
    expect(routesFinder.find("/admin/products", "POST")).toBeNull()
  })

  it("should match a wildcard within a segment", () => {
    expect(routesFinder.find("/admin/custom", "POST")?.matcher).toBe(
      "/admin/custom*"
    )
    expect(routesFinder.find("/admin/customers/1", "POST")?.matcher).toBe(
      "/admin/custom*"
    )
  })

  describe("match cache", () => {
    const createFinder = () => {
      const matcher = /^\/store\/carts\/[^/]+$/
      const testSpy = jest.spyOn(matcher, "test")
      const finder = new RoutesFinder([{ matcher, method: "GET" as const }])
      return { finder, testSpy }
    }

    it("should not run the matcher again for a cached path", () => {
      const { finder, testSpy } = createFinder()

      finder.find("/store/carts/cart_1", "GET")
      finder.find("/store/carts/cart_1", "GET")

      expect(testSpy).toHaveBeenCalledTimes(1)
    })

    it("should evict the least recently used path once 1000 paths are cached", () => {
      const { finder, testSpy } = createFinder()

      finder.find("/store/carts/hot", "GET")
      finder.find("/store/carts/cold", "GET")
      for (let i = 0; i < 998; i++) {
        finder.find(`/store/unknown/${i}`, "GET")
      }
      finder.find("/store/carts/hot", "GET")
      finder.find("/store/unknown/overflow", "GET")
      testSpy.mockClear()

      expect(finder.find("/store/carts/hot", "GET")).not.toBeNull()
      expect(testSpy).not.toHaveBeenCalled()

      expect(finder.find("/store/carts/cold", "GET")).not.toBeNull()
      expect(testSpy).toHaveBeenCalledTimes(1)
    })
  })
})
