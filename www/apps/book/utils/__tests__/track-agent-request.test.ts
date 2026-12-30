// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockAfter = vi.fn()
const mockCapture = vi.fn()
const mockShutdown = vi.fn()

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (callback: () => Promise<void>) => mockAfter(callback),
}))
vi.mock("posthog-node", () => ({
  PostHog: class {
    capture = mockCapture
    shutdown = mockShutdown
  },
}))
vi.mock("docs-utils", () => ({
  getAgentName: (userAgent: string | null) => `agent:${userAgent}`,
}))

import { NextRequest } from "next/server"
import { trackAgentRequest } from "../track-agent-request"

const track = async (
  headers: Record<string, string> = {},
  properties?: Record<string, unknown>
) => {
  const req = new NextRequest("https://internal.host/search?q=cart", {
    headers,
  })
  trackAgentRequest(req, "docs_requested", properties)
  await mockAfter.mock.calls[0][0]()

  return mockCapture.mock.calls[0][0]
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://docs.medusajs.com")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("trackAgentRequest", () => {
  test("captures the event only after the response is sent", async () => {
    const req = new NextRequest("https://internal.host/search")
    trackAgentRequest(req, "docs_requested")
    expect(mockCapture).not.toHaveBeenCalled()

    await mockAfter.mock.calls[0][0]()
    expect(mockCapture).toHaveBeenCalledOnce()
    expect(mockShutdown).toHaveBeenCalledOnce()
  })

  test("captures the request's details", async () => {
    expect(
      await track(
        { "user-agent": "claude", referer: "https://example.com" },
        { status: 200 }
      )
    ).toEqual({
      distinctId: "anonymous",
      event: "docs_requested",
      properties: {
        $current_url: "https://docs.medusajs.com/search",
        $raw_user_agent: "claude",
        $ip: undefined,
        agent: "agent:claude",
        referrer: "https://example.com",
        status: 200,
      },
    })
  })

  test.each([
    [
      "Cloudflare's header",
      { "cf-connecting-ip": "192.0.2.1", "x-forwarded-for": "192.0.2.2" },
      "192.0.2.1",
    ],
    [
      "the first forwarded address",
      { "x-forwarded-for": "192.0.2.2 , 192.0.2.3" },
      "192.0.2.2",
    ],
  ])("reads the IP from %s", async (_, headers, expected) => {
    const { properties } = await track(headers as Record<string, string>)
    expect(properties.$ip).toBe(expected)
  })
})
