import express from "express"
import apiLoader from "../api"

jest.mock("@medusajs/framework/http", () => ({
  ApiLoader: jest.fn().mockImplementation(() => ({ load: jest.fn() })),
}))

const parseQuery = async (queryString: string) => {
  const app = express()
  const use = jest.spyOn(app, "use")
  const container = {
    resolve: () => ({ projectConfig: { http: {} } }),
  } as any

  await apiLoader({ app, container, plugins: [] })

  const middleware = use.mock.calls[0][0] as any
  const req = { url: `/health?${queryString}` } as any
  const next = jest.fn()
  middleware(req, {}, next)

  expect(next).toHaveBeenCalledTimes(1)
  return req.query
}

describe("query string parsing", () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `prod_${i}`)

  it.each([
    ["indexed", (id: string, i: number) => `id[${i}]=${id}`],
    ["bracketed", (id: string) => `id[]=${id}`],
    ["repeated", (id: string) => `id=${id}`],
  ])("should parse 1000 %s values as an array", async (_, format) => {
    const query = await parseQuery(ids.map(format).join("&"))

    expect(query).toEqual({ id: ids })
  })

  it("should parse indexes above the limit as object keys", async () => {
    const query = await parseQuery("id[1000]=prod_1")

    expect(query).toEqual({ id: { 1000: "prod_1" } })
  })
})
