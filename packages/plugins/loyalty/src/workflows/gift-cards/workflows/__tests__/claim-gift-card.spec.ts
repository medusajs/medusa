import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { claimGiftCardWorkflow } from "../claim-gift-card"

describe("claimGiftCardWorkflow", () => {
  it("should throw a not found error when no gift card has the code", async () => {
    const data = {
      gift_card: [],
      customer: [{ id: "cus_123", has_account: true }],
    }

    const container = createContainer() as unknown as MedusaContainer
    container.register({
      [ContainerRegistrationKeys.QUERY]: asValue({
        graph: async ({ entity }) => ({ data: data[entity] }),
      }),
    })

    const { errors } = await claimGiftCardWorkflow(container).run({
      input: { code: "DOES-NOT-EXIST", customer_id: "cus_123" },
      throwOnError: false,
    })

    expect(errors[0]?.error).toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
      message: "Gift card DOES-NOT-EXIST not found",
    })
  })
})
