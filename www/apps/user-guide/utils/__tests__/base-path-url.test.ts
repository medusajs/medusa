import { afterEach, describe, expect, test, vi } from "vitest"
import { basePathUrl } from "../base-path-url"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("basePathUrl", () => {
  test("prefixes the path with the base path", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/base")
    expect(basePathUrl("/images/logo.png")).toBe("/base/images/logo.png")
  })

  test("returns the base path when no path is passed", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/base")
    expect(basePathUrl()).toBe("/base")
  })

  test("returns the path unchanged when there's no base path", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", undefined)
    expect(basePathUrl("/images/logo.png")).toBe("/images/logo.png")
  })
})
