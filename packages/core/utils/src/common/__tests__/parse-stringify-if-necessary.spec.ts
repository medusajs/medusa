import { parseStringifyIfNecessary } from "../parse-stringify-if-necessary"

describe("parseStringifyIfNecessary", () => {
  it("should deep copy plain objects and drop non-serializable values", () => {
    const nested = { b: 2 }
    const input = { a: 1, nested, fn: () => {}, undef: undefined }

    const result = parseStringifyIfNecessary(input)

    expect(result).toEqual({ a: 1, nested: { b: 2 } })
    expect(result.nested).not.toBe(nested)
  })

  it("should copy objects with a null prototype", () => {
    const input = Object.create(null)
    input.a = 1

    expect(parseStringifyIfNecessary(input)).toEqual({ a: 1 })
    expect(parseStringifyIfNecessary(Object.create(null))).toEqual({})
  })

  it("should copy objects that have a hasOwnProperty key", () => {
    const input = JSON.parse('{"hasOwnProperty":"x","a":1}')

    expect(parseStringifyIfNecessary(input)).toEqual({
      hasOwnProperty: "x",
      a: 1,
    })
    expect(
      parseStringifyIfNecessary({ nested: { hasOwnProperty: 1, b: 2 } })
    ).toEqual({ nested: { hasOwnProperty: 1, b: 2 } })
  })

  it("keeps the message and name of errors, without their stack", () => {
    const error = Object.assign(new Error("boom"), { code: "E_BOOM" })

    const copy = parseStringifyIfNecessary({ errors: [{ error }] })

    expect(copy.errors[0].error).toEqual({
      name: "Error",
      message: "boom",
      code: "E_BOOM",
    })
  })

  it("leaves out an error's properties that can't be serialized", () => {
    const request: Record<string, unknown> = {}
    request.self = request
    const error = Object.assign(new Error("Request failed"), {
      code: "ERR_BAD_REQUEST",
      request,
    })

    expect(parseStringifyIfNecessary(error)).toEqual({
      name: "Error",
      message: "Request failed",
      code: "ERR_BAD_REQUEST",
    })
  })

  it("copies an error with its own toJSON as that returns it", () => {
    const request: Record<string, unknown> = {}
    request.self = request
    const error = Object.assign(new Error("Request failed"), {
      request,
      toJSON: () => ({ message: "Request failed", code: "ERR_BAD_REQUEST" }),
    })

    expect(parseStringifyIfNecessary(error)).toEqual({
      message: "Request failed",
      code: "ERR_BAD_REQUEST",
    })
  })
})
