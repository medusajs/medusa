import { MedusaContext } from "../context-parameter"
import { InjectManager } from "../inject-manager"
import { NormalizeUpdateArgs } from "../normalize-update-args"

describe("NormalizeUpdateArgs", () => {
  const warn = jest.fn()
  const getFreshManager = jest.fn(() => "fresh")

  class FakeService {
    __container__ = { logger: { warn } }
    baseRepository_ = { getFreshManager }

    @NormalizeUpdateArgs()
    @InjectManager()
    async update(
      input: any,
      data?: any,
      @MedusaContext() sharedContext: any = {}
    ): Promise<any> {
      return { input, data, sharedContext }
    }
  }

  const service = new FakeService() as any
  const taggedContext = { __type: "MedusaContext", requestId: "req" }

  beforeEach(() => jest.clearAllMocks())

  it.each([
    ["an id", { id: "1", name: "a" }, "1", { name: "a" }],
    [
      "a selector",
      { selector: { name: "a" }, data: { name: "b" } },
      { name: "a" },
      { name: "b" },
    ],
    ["an array", [{ id: "1", name: "a" }], [{ id: "1", name: "a" }], undefined],
  ])(
    "normalizes %s with and without a context",
    async (_, arg, input, data) => {
      expect(await service.update(arg)).toMatchObject({ input, data })

      const result = await service.update(arg, taggedContext)
      expect(result.input).toEqual(input)
      expect(result.data).toEqual(data)
      expect(result.sharedContext.requestId).toBe("req")
      expect(warn).not.toHaveBeenCalled()
    }
  )

  it("recognizes an untagged context with a transaction manager", async () => {
    const result = await service.update(
      { id: "1", name: "a" },
      { transactionManager: "trx" }
    )

    expect(result.data).toEqual({ name: "a" })
    expect(result.sharedContext.transactionManager).toBe("trx")
  })

  it.each([
    ["id", ["1", { name: "a" }]],
    ["ids", [["1", "2"], { name: "a" }]],
    ["selector", [{ id: "1" }, { name: "a" }]],
    ["undefined data", [{ id: "1" }, undefined]],
  ])("keeps positional arguments with %s", async (_, args) => {
    const result = await service.update(...args, taggedContext)

    expect(result.input).toEqual(args[0])
    expect(result.data).toEqual(args[1])
    expect(result.sharedContext.requestId).toBe("req")

    const withoutContext = await service.update(...args)
    expect(withoutContext.input).toEqual(args[0])
    expect(withoutContext.data).toEqual(args[1])
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([undefined, null, "1", ["1"]])(
    "rejects when the selector is %p",
    async (selector) => {
      await expect(
        service.update({ selector, data: { name: "a" } })
      ).rejects.toThrow(`"selector" must be an object`)
      expect(getFreshManager).not.toHaveBeenCalled()
    }
  )

  it("accepts an empty selector", async () => {
    expect(
      await service.update({ selector: {}, data: { name: "a" } })
    ).toMatchObject({ input: {}, data: { name: "a" } })
  })

  it("warns when the object has no id or selector", async () => {
    const result = await service.update({ name: "a" })

    expect(result.input).toEqual({ name: "a" })
    expect(result.data).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("update was"))
  })
})
