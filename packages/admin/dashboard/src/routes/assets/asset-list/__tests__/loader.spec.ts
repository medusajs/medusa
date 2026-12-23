import { LoaderFunctionArgs } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { assetListLoader } from "../loader"

const { list } = vi.hoisted(() => ({ list: vi.fn() }))

vi.mock("../../../../lib/client", () => ({
  sdk: { admin: { asset: { list } } },
}))

vi.mock("../../../../lib/query-client", () => ({
  queryClient: {
    ensureQueryData: ({ queryFn }: { queryFn: () => unknown }) => queryFn(),
  },
}))

const loadAssets = (search = "") =>
  assetListLoader({
    request: new Request(`http://localhost/settings/files${search}`),
  } as LoaderFunctionArgs)

describe("assetListLoader", () => {
  beforeEach(() => {
    list.mockReset()
    list.mockResolvedValue({ assets: [], count: 0 })
  })

  it("loads the newest assets by default", async () => {
    await loadAssets()

    expect(list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      order: "-created_at",
      q: undefined,
    })
  })

  it("applies the table's search params", async () => {
    await loadAssets("?q=2026&order=filename&offset=40")

    expect(list).toHaveBeenCalledWith({
      limit: 20,
      offset: 40,
      order: "filename",
      q: "2026",
    })
  })
})
