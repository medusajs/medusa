// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("next/cache", () => ({
  unstable_cache: (callback: unknown) => callback,
}))

import { addExtraToMd } from "docs-utils"
import { getCleanMdCached } from "../get-clean-md-cached"

const baseUrl = "https://docs.medusajs.com"

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_BASE_URL", baseUrl)
  vi.stubEnv("CLOUDFLARE_ENV", "1")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("getCleanMdCached", () => {
  test("removes MDX syntax from the content", async () => {
    const md = await getCleanMdCached(
      'export const metadata = { title: "Page" }\n\n# Page\n\nContent.',
      { removeExtra: true }
    )
    expect(md).toContain("# Page")
    expect(md).toContain("Content.")
    expect(md).not.toContain("metadata")
  })

  test("resolves links to absolute URLs", async () => {
    const md = await getCleanMdCached(
      "[Relative](/learn) and [Cross-project](!resources!/recipes)",
      { removeExtra: true }
    )
    expect(md).toContain(`[Relative](${baseUrl}/learn)`)
    expect(md).toContain(`[Cross-project](${baseUrl}/resources/recipes)`)
  })

  test("adds the extra content unless it's removed", async () => {
    const content = "# Page"
    const clean = await getCleanMdCached(content, { removeExtra: true })
    const withExtra = await getCleanMdCached(content)
    expect(withExtra).toBe(addExtraToMd(clean, { baseUrl }))
    expect(withExtra).not.toBe(clean)
  })
})
