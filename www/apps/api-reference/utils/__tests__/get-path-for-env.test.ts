import { afterEach, describe, expect, test, vi } from "vitest"
import { getPathForEnv } from "../get-path-for-env"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getPathForEnv", () => {
  test("keeps the URL's protocol when specs are loaded from R2", () => {
    vi.stubEnv("SPECS_R2_BASE_URL", "https://assets.medusajs.com")
    expect(getPathForEnv("https://assets.medusajs.com", "specs", "store")).toBe(
      "https://assets.medusajs.com/specs/store"
    )
  })

  test("normalizes the path when specs are loaded from the file system", () => {
    vi.stubEnv("SPECS_R2_BASE_URL", undefined)
    expect(getPathForEnv("/app/", "specs", "../specs/store")).toBe(
      "/app/specs/store"
    )
  })
})
