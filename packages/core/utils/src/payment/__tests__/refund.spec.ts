import { expectTypeOf } from "expect-type"
import { RefundDTO } from "@medusajs/types"
import { RefundStatus } from "../refund"

describe("RefundDTO", () => {
  it("should expose the refund status with the RefundStatus values", () => {
    expectTypeOf<RefundDTO["status"]>().toEqualTypeOf<
      `${RefundStatus}` | undefined
    >()

    const refund = {
      status: RefundStatus.SUCCEEDED,
    } as Pick<RefundDTO, "status">

    expect(refund.status).toEqual("succeeded")
  })

  it("should keep a refund without a status assignable to RefundDTO", () => {
    expectTypeOf<Omit<RefundDTO, "status">>().toMatchTypeOf<RefundDTO>()
  })
})
