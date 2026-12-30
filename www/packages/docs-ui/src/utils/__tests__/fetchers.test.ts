import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// mock functions
const mockFetch = vi.fn()

import { getAnnouncements } from "../get-announcements"
import { getCloudStatus } from "../get-cloud-status"
import { swrFetcher } from "../swr-fetcher"

beforeEach(() => {
  mockFetch.mockReset()
  vi.stubGlobal("fetch", mockFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("getAnnouncements", () => {
  it("returns the announcements", async () => {
    mockFetch.mockResolvedValue(Response.json({ announcements: [{ id: "1" }] }))
    expect(await getAnnouncements()).toEqual([{ id: "1" }])
  })

  it("throws an error when the request fails", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 500 }))
    await expect(getAnnouncements()).rejects.toThrow(
      "Failed to fetch announcements"
    )
  })
})

describe("getCloudStatus", () => {
  it("returns the status", async () => {
    const status = { indicator: "none", description: "Operational" }
    mockFetch.mockResolvedValue(Response.json({ status }))
    expect(await getCloudStatus()).toEqual(status)
  })

  it("throws an error when the request fails", async () => {
    mockFetch.mockResolvedValue(new Response("", { status: 500 }))
    await expect(getCloudStatus()).rejects.toThrow("Failed to fetch")
  })

  it("throws an error when the response has no status", async () => {
    mockFetch.mockResolvedValue(Response.json({}))
    await expect(getCloudStatus()).rejects.toThrow("unexpected format")
  })
})

describe("swrFetcher", () => {
  it("returns the response's data", async () => {
    mockFetch.mockResolvedValue(Response.json({ id: "1" }))
    expect(await swrFetcher("/api")).toEqual({ id: "1" })
    expect(mockFetch.mock.calls[0][0]).toBe("/api")
  })
})
