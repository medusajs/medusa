import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { claimStoreCreditAccountWorkflow } from "../claim-store-credit-account"

const hoursFromNow = (hours: number) =>
  new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()

const setup = (giftCardExpiresAt: string | null) => {
  const data = {
    store_credit_account: (filters) =>
      filters.code
        ? [
            {
              id: "sca_source",
              code: "SC-SOURCE",
              customer_id: null,
              currency_code: "usd",
              balance: 50,
            },
          ].filter(({ code }) => code === filters.code)
        : [
            {
              id: "sca_target",
              code: "SC-TARGET",
              customer_id: "cus_123",
              currency_code: "usd",
              balance: 0,
            },
          ],
    customer: () => [{ id: "cus_123", has_account: true }],
    gift_card_store_credit_account: () => [
      {
        gift_card: { code: "GC-CARD", expires_at: giftCardExpiresAt },
      },
    ],
  }

  const storeCreditModule = {
    createStoreCreditAccounts: jest.fn(),
    debitAccounts: jest.fn().mockResolvedValue([]),
    creditAccounts: jest.fn().mockResolvedValue([]),
    deleteTransactions: jest.fn(),
  }

  const container = createContainer() as unknown as MedusaContainer
  container.register({
    [ContainerRegistrationKeys.QUERY]: asValue({
      graph: async ({ entity, filters }) => ({
        data: data[entity](filters),
      }),
    }),
    store_credit: asValue(storeCreditModule),
  })

  return { container, storeCreditModule }
}

describe("claimStoreCreditAccountWorkflow", () => {
  it("should not claim the account of a gift card that has expired", async () => {
    const { container, storeCreditModule } = setup(hoursFromNow(-1))

    const { errors } = await claimStoreCreditAccountWorkflow(container).run({
      input: { code: "SC-SOURCE", customer_id: "cus_123" },
      throwOnError: false,
    })

    expect(errors[0]?.error.message).toEqual("Gift card (GC-CARD) has expired")
    expect(storeCreditModule.debitAccounts).not.toHaveBeenCalled()
    expect(storeCreditModule.creditAccounts).not.toHaveBeenCalled()
  })

  it("should claim the account of a gift card that has not expired", async () => {
    const { container, storeCreditModule } = setup(hoursFromNow(1))

    const { errors } = await claimStoreCreditAccountWorkflow(container).run({
      input: { code: "SC-SOURCE", customer_id: "cus_123" },
      throwOnError: false,
    })

    expect(errors).toEqual([])
    expect(storeCreditModule.creditAccounts).toHaveBeenCalledWith([
      expect.objectContaining({ account_id: "sca_target" }),
    ])
  })

  it("should throw a not found error when no account has the code", async () => {
    const { container, storeCreditModule } = setup(null)

    const { errors } = await claimStoreCreditAccountWorkflow(container).run({
      input: { code: "DOES-NOT-EXIST", customer_id: "cus_123" },
      throwOnError: false,
    })

    expect(errors[0]?.error).toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
      message: "Store credit account DOES-NOT-EXIST not found",
    })
    expect(storeCreditModule.createStoreCreditAccounts).not.toHaveBeenCalled()
    expect(storeCreditModule.creditAccounts).not.toHaveBeenCalled()
  })
})
