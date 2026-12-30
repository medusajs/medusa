import { normalizeBulkUpdateInput } from "../normalize-bulk-update-input"

describe("normalizeBulkUpdateInput", () => {
  const service = {
    list: jest.fn(async () => [{ id: "1" }, { id: "2" }]),
  }

  beforeEach(() => jest.clearAllMocks())

  it("resolves ids and selectors, with later updates taking precedence", async () => {
    const sharedContext = { requestId: "req" }
    const result = await normalizeBulkUpdateInput<{
      name?: string
      handle?: string
    }>(
      [
        { id: "1", name: "a", handle: "a" },
        { selector: { name: "x" }, data: { name: "b" } },
      ],
      service,
      sharedContext
    )

    expect(result).toEqual([
      { id: "1", name: "b", handle: "a" },
      { id: "2", name: "b" },
    ])
    expect(service.list).toHaveBeenCalledWith({ name: "x" }, {}, sharedContext)
  })

  it("does not query when all updates have an id", async () => {
    await normalizeBulkUpdateInput([{ id: "1" }], service)
    expect(service.list).not.toHaveBeenCalled()
  })

  it.each([undefined, null, "1", ["1"]])(
    "throws without querying when a selector is %p",
    async (selector) => {
      await expect(
        normalizeBulkUpdateInput(
          [{ selector: selector as any, data: { name: "a" } }],
          service
        )
      ).rejects.toThrow(`"selector" must be an object`)
      expect(service.list).not.toHaveBeenCalled()
    }
  )

  it("throws when an update has no id or selector", async () => {
    await expect(
      normalizeBulkUpdateInput([{ name: "a" } as any], service)
    ).rejects.toThrow('either an "id" or a "selector"')
  })
})
