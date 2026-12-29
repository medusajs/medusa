import React from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"

const mockCapture = vi.fn()
const mockGetSessionId = vi.fn(() => "session-1")

vi.mock("posthog-js", () => ({
  default: {
    capture: (...args: unknown[]) => mockCapture(...args),
    get_session_id: () => mockGetSessionId(),
    _isIdentified: () => false,
    identify: vi.fn(),
    group: vi.fn(),
  },
}))

vi.mock("@/providers/Analytics/providers/segment", () => ({
  useSegmentAnalytics: () => ({ track: vi.fn() }),
}))

vi.mock("@/providers/Analytics/providers/reo-dev", () => ({
  useReoDevAnalytics: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => "/fundamentals/modules",
}))

import { AnalyticsProvider } from "../index"
import { getAiReferralSource } from "../ai-referral"

const land = ({
  url = "https://docs.medusajs.com/learn/fundamentals/modules",
  referrer = "",
}: {
  url?: string
  referrer?: string
}) => {
  const { hostname, pathname, search } = new URL(url)
  vi.stubGlobal("location", { hostname, pathname, search })
  vi.spyOn(document, "referrer", "get").mockReturnValue(referrer)

  render(
    <AnalyticsProvider>
      <div>Test</div>
    </AnalyticsProvider>
  )
  cleanup()
}

beforeEach(() => {
  localStorage.clear()
  mockCapture.mockClear()
  mockGetSessionId.mockReturnValue("session-1")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("getAiReferralSource", () => {
  test.each([
    ["chatgpt.com", "chatgpt"],
    ["chatgpt", "chatgpt"],
    ["ChatGPT.com", "chatgpt"],
    ["openai", "chatgpt"],
    ["perplexity", "perplexity"],
    ["gemini", "gemini"],
  ])("maps utm_source %s to %s without a referrer", (utmSource, expected) => {
    expect(getAiReferralSource("", `?utm_source=${utmSource}`)).toBe(expected)
  })

  test.each([
    ["https://chatgpt.com/", "chatgpt"],
    ["https://chat.openai.com/", "chatgpt"],
    ["https://gemini.google.com/app", "gemini"],
    ["https://claude.ai/", "claude"],
    ["https://www.perplexity.ai/", "perplexity"],
    ["https://copilot.microsoft.com/", "copilot"],
    ["https://chat.mistral.ai/", "mistral"],
    ["https://grok.com/", "grok"],
    ["https://chat.deepseek.com/", "deepseek"],
  ])("maps referrer %s to %s without utm_source", (referrer, expected) => {
    expect(getAiReferralSource(referrer, "")).toBe(expected)
  })

  test("prefers utm_source over the referrer", () => {
    expect(
      getAiReferralSource("https://claude.ai/", "?utm_source=chatgpt.com")
    ).toBe("chatgpt")
  })

  test("falls back to the referrer when utm_source isn't an AI source", () => {
    expect(
      getAiReferralSource("https://claude.ai/", "?utm_source=newsletter")
    ).toBe("claude")
  })

  test.each([
    ["", ""],
    ["https://www.google.com/", ""],
    ["https://medusajs.com/", "?utm_source=newsletter"],
    ["not a url", ""],
    ["https://notchatgpt.com/", ""],
    ["https://chatgpt.com.example.com/", ""],
    ["https://example.com/claude.ai", ""],
    ["", "?utm_source=notchatgpt.com"],
    ["", "?utm_source=constructor"],
  ])("returns undefined for referrer '%s' and search '%s'", (...args) => {
    expect(getAiReferralSource(...args)).toBeUndefined()
  })
})

describe("ai_referral_landed", () => {
  test("sends the source and the path with the base path", () => {
    land({
      url: "https://docs.medusajs.com/learn/fundamentals/modules?utm_source=openai",
    })

    expect(mockCapture).toHaveBeenCalledTimes(1)
    expect(mockCapture).toHaveBeenCalledWith("ai_referral_landed", {
      ai_source: "chatgpt",
      landing_path: "/learn/fundamentals/modules",
    })
  })

  test("sends one event per session across page loads", () => {
    land({ referrer: "https://claude.ai/" })
    land({
      url: "https://docs.medusajs.com/resources?utm_source=chatgpt.com",
    })

    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  test("sends another event in a new session", () => {
    land({ referrer: "https://claude.ai/" })
    mockGetSessionId.mockReturnValue("session-2")
    land({ referrer: "https://claude.ai/" })

    expect(mockCapture).toHaveBeenCalledTimes(2)
  })

  test("doesn't send an event without an AI source", () => {
    land({ referrer: "https://www.google.com/" })

    expect(mockCapture).not.toHaveBeenCalled()
  })

  test("doesn't send an event outside production", () => {
    land({ url: "https://preview.vercel.app/learn?utm_source=chatgpt.com" })

    expect(mockCapture).not.toHaveBeenCalled()
  })

  test("doesn't send an event when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied")
    })
    land({ referrer: "https://claude.ai/" })

    expect(mockCapture).not.toHaveBeenCalled()
  })
})
