import { afterEach, describe, expect, it, vi } from "vitest"
import { getBrowser, getOsShortcut } from "../os-browser-utils"

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64"

const stubUserAgent = (userAgent: string) =>
  vi.stubGlobal("navigator", { userAgent })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("getBrowser", () => {
  it.each([
    [
      "Chrome",
      `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`,
    ],
    [
      "Safari",
      `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`,
    ],
    ["Firefox", `${WINDOWS}; rv:140.0) Gecko/20100101 Firefox/140.0`],
    ["Internet Explorer", `${WINDOWS}; Trident/7.0; rv:11.0) like Gecko`],
    ["unknown", "curl/8.0"],
  ])("detects %s", (browser, userAgent) => {
    stubUserAgent(userAgent)
    expect(getBrowser()).toBe(browser)
  })

  it("returns unknown on the server", () => {
    vi.stubGlobal("navigator", undefined)
    expect(getBrowser()).toBe("unknown")
  })
})

describe("getOsShortcut", () => {
  it("returns the command key on macOS", () => {
    stubUserAgent(MAC)
    expect(getOsShortcut()).toBe("⌘")
  })

  it.each([
    `${WINDOWS}; rv:140.0) Gecko/20100101 Firefox/140.0`,
    "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  ])("returns the control key for %s", (userAgent) => {
    stubUserAgent(userAgent)
    expect(getOsShortcut()).toBe("Ctrl")
  })

  it.each([
    undefined,
    { userAgent: "Node.js/24" },
    { userAgent: "Cloudflare-Workers" },
  ])(
    "returns the command key on a server with the navigator %j",
    (navigator) => {
      vi.stubGlobal("navigator", navigator)
      expect(getOsShortcut()).toBe("⌘")
    }
  )
})
