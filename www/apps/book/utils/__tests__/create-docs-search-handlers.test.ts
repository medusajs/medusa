// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

// mock functions
const mockTrackAgentRequest = vi.fn()
const mockFetch = vi.fn()

vi.mock("../track-agent-request", () => ({
  trackAgentRequest: (...args: unknown[]) => mockTrackAgentRequest(...args),
}))

import { createDocsSearchHandlers } from "../create-docs-search-handlers"

const url = "https://docs.medusajs.com/search"
const { GET, POST, OPTIONS } = createDocsSearchHandlers()

const get = async (params: Record<string, string>, headers = {}) =>
  GET(new NextRequest(`${url}?${new URLSearchParams(params)}`, { headers }))

const post = async (body: string) =>
  POST(new NextRequest(url, { method: "POST", body }))

const getSentBody = () => JSON.parse(mockFetch.mock.calls[0][1].body)
const getTrackedProperties = () => mockTrackAgentRequest.mock.calls[0][2]

beforeEach(() => {
  mockTrackAgentRequest.mockReset()
  mockFetch.mockReset()
  mockFetch.mockImplementation(async () =>
    Response.json([
      { source_url: "https://docs.medusajs.com/learn", content: "Learn" },
      { source_url: "https://docs.medusajs.com/cloud", content: "Cloud" },
    ])
  )
  vi.stubGlobal("fetch", mockFetch)
  vi.stubEnv("KAPA_API_KEY", "test-key")
  vi.stubEnv("KAPA_PROJECT_ID", "test-project")
  vi.stubEnv("NEXT_PUBLIC_INTEGRATION_ID", "test-integration")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("GET", () => {
  test("returns the results as JSON", async () => {
    const res = await get({ q: " cart " })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      query: "cart",
      results: [
        { url: "https://docs.medusajs.com/learn", content: "Learn" },
        { url: "https://docs.medusajs.com/cloud", content: "Cloud" },
      ],
    })
    expect(res.headers.get("access-control-allow-origin")).toBe("*")
    expect(res.headers.get("cache-control")).toContain("public")
    expect(res.headers.get("vary")).toBe("accept")
  })

  test("returns the results as Markdown when requested", async () => {
    const res = await get({ q: "cart" }, { accept: "text/markdown" })
    expect(res.headers.get("content-type")).toContain("text/markdown")
    expect(await res.text()).toBe(
      [
        '# Medusa documentation results for "cart"',
        "## Source: https://docs.medusajs.com/learn\n\nLearn",
        "## Source: https://docs.medusajs.com/cloud\n\nCloud",
      ].join("\n\n---\n\n")
    )
  })

  test("sends the query to the retrieval API", async () => {
    await get({ q: "cart" })
    const [requestUrl, options] = mockFetch.mock.calls[0]
    expect(requestUrl).toBe(
      "https://api.kapa.ai/query/v1/projects/test-project/retrieval/"
    )
    expect(options.headers["x-api-key"]).toBe("test-key")
    expect(getSentBody()).toEqual({
      query: "cart",
      integration_id: "test-integration",
      top_k: 5,
      max_chars: 20000,
    })
  })

  test.each([
    ["3", 3],
    ["100", 15],
    ["0", 5],
    ["-1", 5],
    ["1.5", 5],
    ["invalid", 5],
  ])("normalizes the limit '%s' to %i", async (limit, expected) => {
    await get({ q: "cart", limit })
    expect(getSentBody().top_k).toBe(expected)
  })
})

describe("errors", () => {
  test.each([{}, { q: "  " }])("requires a query for %o", async (params) => {
    const res = await get(params as Record<string, string>)
    expect(res.status).toBe(400)
    expect(res.headers.get("cache-control")).toBeNull()
    expect(res.headers.get("access-control-allow-origin")).toBe("*")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  test("limits the query's length", async () => {
    expect((await get({ q: "a".repeat(500) })).status).toBe(200)
    expect((await get({ q: "a".repeat(501) })).status).toBe(400)
    expect(mockFetch).toHaveBeenCalledOnce()
  })

  test.each(["KAPA_API_KEY", "KAPA_PROJECT_ID"])(
    "is unavailable without %s",
    async (name) => {
      vi.stubEnv(name, undefined)
      expect((await get({ q: "cart" })).status).toBe(503)
      expect(mockFetch).not.toHaveBeenCalled()
    }
  )

  test("returns an error when the retrieval API fails", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 500 }))
    expect((await get({ q: "cart" })).status).toBe(502)
  })
})

describe("POST", () => {
  test("searches using the request's body", async () => {
    const res = await post(JSON.stringify({ query: "cart", limit: 2 }))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBeNull()
    expect(getSentBody()).toMatchObject({ query: "cart", top_k: 2 })
  })

  test.each(["invalid", "null", '"cart"', '{ "query": 1 }'])(
    "requires a query for the body %s",
    async (body) => {
      expect((await post(body)).status).toBe(400)
    }
  )
})

describe("OPTIONS", () => {
  test("returns the CORS headers", () => {
    const res = OPTIONS()
    expect(res.status).toBe(204)
    expect(res.headers.get("access-control-allow-methods")).toBe(
      "GET, POST, OPTIONS"
    )
  })
})

describe("tracking", () => {
  test("tracks successful requests", async () => {
    await get({ q: "cart", agent: "a".repeat(101), source: "skill" })
    expect(mockTrackAgentRequest).toHaveBeenCalledWith(
      expect.any(NextRequest),
      "docs_search_requested",
      {
        query: "cart",
        limit: 5,
        method: "GET",
        status: 200,
        result_count: 2,
        response_format: "application/json",
        reported_agent: "a".repeat(100),
        source: "skill",
      }
    )
  })

  test("tracks failed requests with a truncated query", async () => {
    await get({ q: "a".repeat(600) })
    expect(getTrackedProperties()).toMatchObject({
      query: "a".repeat(500),
      status: 400,
      result_count: undefined,
    })
  })

  test("prefers the handlers' source over the request's", async () => {
    const handlers = createDocsSearchHandlers({ source: "mcp" })
    await handlers.GET(new NextRequest(`${url}?q=cart&source=skill`))
    expect(getTrackedProperties().source).toBe("mcp")
  })
})
