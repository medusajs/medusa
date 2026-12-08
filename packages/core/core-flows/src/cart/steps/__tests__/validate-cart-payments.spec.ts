import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createWorkflow,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  validateCartPaymentsStep,
  ValidateCartPaymentsStepInput,
} from "../validate-cart-payments"

const workflow = createWorkflow(
  "validate-cart-payments-test",
  (input: WorkflowData<ValidateCartPaymentsStepInput>) => {
    return new WorkflowResponse(validateCartPaymentsStep(input))
  }
)

const buildCart = (sessions: Record<string, unknown>[]) =>
  ({
    id: "cart_1",
    region_id: "reg_1",
    currency_code: "usd",
    total: 100,
    credit_line_total: 0,
    payment_collection: {
      id: "paycol_1",
      amount: 100,
      currency_code: "usd",
      payment_sessions: sessions,
    },
  }) as any

const session = (overrides: Record<string, unknown> = {}) => ({
  id: "payses_1",
  provider_id: "pp_system_default",
  status: "pending",
  amount: 100,
  currency_code: "usd",
  ...overrides,
})

describe("validateCartPaymentsStep", () => {
  let container!: MedusaContainer

  beforeEach(() => {
    container = createContainer() as unknown as MedusaContainer
    container.register({
      [ContainerRegistrationKeys.QUERY]: asValue({
        graph: jest.fn(async () => ({
          data: [{ payment_providers: [{ id: "pp_system_default" }] }],
        })),
      }),
    })
  })

  const run = (cart: any) =>
    workflow(container).run({ input: { cart }, throwOnError: false })

  it("should return the payment sessions that cover the cart's total", async () => {
    const { result, errors } = await run(buildCart([session()]))

    expect(errors).toEqual([])
    expect(result).toEqual([expect.objectContaining({ id: "payses_1" })])
  })

  it("should throw when the payment session's amount is lower than the cart's total", async () => {
    const { errors } = await run(buildCart([session({ amount: 40 })]))

    expect(errors[0]?.error?.message).toEqual(
      "Payment session amount or currency doesn't match the cart. Create a new payment session and try again."
    )
  })

  it("should throw when the payment session's currency differs from the cart's currency", async () => {
    const { errors } = await run(
      buildCart([session({ currency_code: "eur" })])
    )

    expect(errors[0]?.error?.message).toEqual(
      "Payment session amount or currency doesn't match the cart. Create a new payment session and try again."
    )
  })

  it("should ignore a stale payment session and return the one that covers the cart's total", async () => {
    const { result, errors } = await run(
      buildCart([
        session({ id: "payses_stale", amount: 40 }),
        session({ id: "payses_valid" }),
      ])
    )

    expect(errors).toEqual([])
    expect(result).toEqual([expect.objectContaining({ id: "payses_valid" })])
  })

  it("should accept a payment session amount that matches the cart's total after currency rounding", async () => {
    const cart = buildCart([session({ amount: 100 })])
    cart.total = 100.004

    const { errors } = await run(cart)

    expect(errors).toEqual([])
  })
})
