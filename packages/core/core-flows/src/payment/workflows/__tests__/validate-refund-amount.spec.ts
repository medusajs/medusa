import { MedusaContainer } from "@medusajs/framework"
import { createContainer } from "@medusajs/framework/awilix"
import { createWorkflow, WorkflowResponse } from "@medusajs/workflows-sdk"
import { validateRefundPaymentExceedsCapturedAmountStep } from "../refund-payment"
import { validatePaymentsRefundStep } from "../refund-payments"

const makePayment = (captured: number) =>
  ({
    id: "pay_1",
    currency_code: "usd",
    captures: [{ raw_amount: { value: String(captured), precision: 20 } }],
    refunds: [],
  } as any)

const runSingle = (name: string, captured: number, refund: number) => {
  const workflow = createWorkflow(name, () => {
    return new WorkflowResponse(
      validateRefundPaymentExceedsCapturedAmountStep({
        payment: makePayment(captured),
        refundAmount: refund,
      })
    )
  })

  return workflow(createContainer() as unknown as MedusaContainer).run({
    input: {},
    throwOnError: false,
  })
}

const runBatch = (name: string, captured: number, refund: number) => {
  const workflow = createWorkflow(name, () => {
    return new WorkflowResponse(
      validatePaymentsRefundStep({
        payments: [makePayment(captured)],
        input: [{ payment_id: "pay_1", amount: refund }],
      })
    )
  })

  return workflow(createContainer() as unknown as MedusaContainer).run({
    input: {},
    throwOnError: false,
  })
}

describe("validateRefundPaymentExceedsCapturedAmountStep", () => {
  it("refuses a refund one minor unit over the captured amount", async () => {
    const { errors } = await runSingle("single-one-unit-over", 10, 10.01)

    expect(errors[0]?.error.message).toEqual(
      "You are not allowed to refund more than the captured amount"
    )
  })

  it("allows a refund over the captured amount by less than one minor unit", async () => {
    const { errors } = await runSingle("single-sub-unit-over", 87.957975, 87.96)

    expect(errors).toEqual([])
  })
})

describe("validatePaymentsRefundStep", () => {
  it("refuses a refund one minor unit over the captured amount", async () => {
    const { errors } = await runBatch("batch-one-unit-over", 10, 10.01)

    expect(errors[0]?.error.message).toEqual(
      "Payment with id pay_1 is trying to refund amount greater than the refundable amount"
    )
  })

  it("allows a refund over the captured amount by less than one minor unit", async () => {
    const { errors } = await runBatch("batch-sub-unit-over", 87.957975, 87.96)

    expect(errors).toEqual([])
  })
})
