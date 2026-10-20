import {
  cloneValue,
  deserialize,
  serialize,
  serializedSize,
  serializeError,
} from "../serialization/serializer"

describe("serializer", () => {
  it("keeps a large error's name, message start and stack", () => {
    const error = new Error("x".repeat(50_000)) as Error & { body: string }
    error.body = "y".repeat(2 * 1024 * 1024)

    const serialized = serializeError(error)

    expect(serialized).toEqual({
      name: "Error",
      message: "x".repeat(10_000),
      stack: expect.any(String),
      truncated: true,
    })
  })

  it("keeps a small error whole", () => {
    const error = new Error("boom") as Error & { code: string }
    error.code = "E_BOOM"
    expect(serializeError(error)).toEqual(
      expect.objectContaining({ message: "boom", code: "E_BOOM" })
    )
  })

  it("reports what stops a value from being serialized", () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(serializedSize(circular)).toBeInstanceOf(Error)
    expect(serializedSize({ a: 1 })).toEqual(7)
  })

  it("keeps user objects shaped like its tags", () => {
    const value = {
      bigint: { $wfBigInt: "not a number" },
      date: { $wfDate: "not a date" },
      escaped: { $wfEscaped: ["$wfDate", "x"] },
      real: { at: new Date("2026-01-01T00:00:00.000Z"), count: BigInt(3) },
    }

    expect(deserialize(serialize(value))).toEqual(value)
  })

  it("keeps an invalid date", () => {
    const copy = cloneValue({ at: new Date("nope") })

    expect(copy.at).toBeInstanceOf(Date)
    expect(Number.isNaN(copy.at.getTime())).toBe(true)
    expect(serializedSize({ at: new Date("nope") })).toEqual(expect.any(Number))
  })

  it("keeps the name, message and stack of an error with a circular property", () => {
    const request: Record<string, unknown> = {}
    request.self = request
    const error = Object.assign(new TypeError("Request failed"), {
      code: "E_REQUEST",
      request,
    })

    expect(serializeError(error)).toEqual({
      name: "TypeError",
      message: "Request failed",
      stack: error.stack,
      code: "E_REQUEST",
    })
  })

  it("describes a thrown object without a message by its content", () => {
    expect(serializeError({ code: "E_THROWN" })).toEqual({
      code: "E_THROWN",
      message: '{"code":"E_THROWN"}',
    })
  })
})
