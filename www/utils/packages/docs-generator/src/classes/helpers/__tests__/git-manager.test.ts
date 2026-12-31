import { beforeEach, describe, expect, it, vi } from "vitest"
import { GitManager } from "../git-manager.js"

const { exec, paginate, request } = vi.hoisted(() => ({
  exec: vi.fn(),
  paginate: vi.fn(),
  request: vi.fn(),
}))

vi.mock("octokit", () => ({
  Octokit: class {
    request = request
    paginate = paginate
  },
}))
vi.mock("../../../utils/promise-exec.js", () => ({ default: exec }))

const FILES: Record<string, string[]> = { a: ["1.ts", "2.ts"], b: ["2.ts"] }

beforeEach(() => {
  vi.resetAllMocks()
  paginate.mockResolvedValue([{ sha: "a" }, { sha: "b" }])
  request.mockImplementation(async (route: string, { ref }) =>
    route.includes("/commits/")
      ? { data: { files: FILES[ref].map((filename) => ({ filename })) } }
      : { data: { published_at: "2026-01-01" } }
  )
})

describe("GitManager", () => {
  const manager = new GitManager({ owner: "medusajs", repo: "medusa" })

  it("retrieves the unique files since the last release", async () => {
    expect(await manager.getCommitFilesSinceLastRelease()).toEqual([
      "1.ts",
      "2.ts",
    ])
    expect(request.mock.calls[0][0]).toContain("/releases/latest")
    expect(paginate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ owner: "medusajs", since: "2026-01-01" })
    )
  })

  it("retrieves the files since a release's tag", async () => {
    await manager.getCommitFilesSinceRelease("v2.0.0")

    expect(request).toHaveBeenCalledWith(
      expect.stringContaining("/releases/tags/"),
      expect.objectContaining({ tag: "v2.0.0" })
    )
  })

  it("retrieves the changed files of supported packages", async () => {
    exec.mockResolvedValue({
      stdout: "packages/medusa/src/index.ts\npackages/cli/src/index.ts\n",
    })

    expect(await manager.getDiffFiles()).toEqual([
      "packages/medusa/src/index.ts",
    ])
  })
})
