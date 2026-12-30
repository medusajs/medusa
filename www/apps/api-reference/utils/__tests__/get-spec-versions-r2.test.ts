import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

// mock functions
const mockList = vi.fn()
const mockGetCloudflareContext = vi.fn()

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: (options: unknown) => mockGetCloudflareContext(options),
}))

import { getSpecVersions, specVersionExists } from "../get-spec-versions"

const prefix = "api-reference/specs/versions/"

beforeEach(() => {
  mockList.mockReset()
  mockGetCloudflareContext.mockReset()
  mockGetCloudflareContext.mockResolvedValue({
    env: { SPECS_R2_BUCKET: { list: mockList } },
  })
  vi.stubEnv("SPECS_R2_BASE_URL", "https://assets.medusajs.com/api-reference")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getSpecVersions", () => {
  test("lists all pages of the bucket sorted from newest to oldest", async () => {
    mockList
      .mockResolvedValueOnce({
        delimitedPrefixes: [`${prefix}2.9.0/`, `${prefix}2.10.1/`],
        truncated: true,
        cursor: "next",
      })
      .mockResolvedValueOnce({
        delimitedPrefixes: [`${prefix}2.10.0/`],
        truncated: false,
      })
    expect(await getSpecVersions()).toEqual(["2.10.1", "2.10.0", "2.9.0"])
    expect(mockList).toHaveBeenNthCalledWith(1, {
      prefix,
      delimiter: "/",
      cursor: undefined,
    })
    expect(mockList).toHaveBeenNthCalledWith(2, {
      prefix,
      delimiter: "/",
      cursor: "next",
    })
  })

  test.each([
    ["is empty", () => mockList.mockResolvedValue({ delimitedPrefixes: [] })],
    ["fails", () => mockList.mockRejectedValue(new Error("Failed"))],
    [
      "isn't configured",
      () => mockGetCloudflareContext.mockResolvedValue({ env: {} }),
    ],
  ])("falls back to the file system when the bucket %s", async (_, setup) => {
    setup()
    vi.stubEnv("SPECS_R2_BASE_URL", "https://assets.medusajs.com")
    const versions = await getSpecVersions()
    vi.stubEnv("SPECS_R2_BASE_URL", undefined)
    expect(versions).toEqual(await getSpecVersions())
    expect(versions.length).toBeGreaterThan(0)
  })
})

describe("specVersionExists", () => {
  test("looks up only the version in the bucket", async () => {
    mockList.mockResolvedValue({ objects: [{}], delimitedPrefixes: [] })
    expect(await specVersionExists("9999.0.0")).toBe(true)
    expect(mockList).toHaveBeenCalledWith({
      prefix: `${prefix}9999.0.0/`,
      limit: 1,
    })
  })

  test("doesn't query the bucket for malformed versions", async () => {
    expect(await specVersionExists("../secrets")).toBe(false)
    expect(mockList).not.toHaveBeenCalled()
  })

  test("returns false when the version isn't in the bucket or file system", async () => {
    mockList.mockResolvedValue({ objects: [], delimitedPrefixes: [] })
    expect(await specVersionExists("9999.0.0")).toBe(false)
  })
})
