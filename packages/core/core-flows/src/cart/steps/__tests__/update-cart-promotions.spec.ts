import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  Modules,
  PromotionActions,
} from "@medusajs/framework/utils"
import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { updateCartPromotionsStep } from "../update-cart-promotions"

const testUpdateCartPromotionsWorkflow = createWorkflow(
  "test-update-cart-promotions-step",
  (input: { id: string; promo_codes?: string[]; action?: PromotionActions }) => {
    const res = updateCartPromotionsStep(input)
    return new WorkflowResponse(res)
  }
)

describe("updateCartPromotionsStep", () => {
  let container: MedusaContainer
  let remoteLink: { create: jest.Mock; dismiss: jest.Mock }
  let remoteQuery: jest.Mock
  let query: { graph: jest.Mock }

  beforeEach(() => {
    remoteLink = {
      create: jest.fn(async () => []),
      dismiss: jest.fn(async () => []),
    }
    remoteQuery = jest.fn(async () => [
      { cart_id: "cart_1", promotion_id: "promo_1" },
      { cart_id: "cart_1", promotion_id: "promo_2" },
    ])
    query = {
      graph: jest.fn(async ({ filters }) => {
        const all = [
          { id: "promo_1", code: "CODE1" },
          { id: "promo_2", code: "CODE2" },
          { id: "promo_3", code: "CODE3" },
        ]
        return {
          data: all.filter((p) => filters.code.includes(p.code)),
        }
      }),
    }

    container = createContainer() as unknown as MedusaContainer
    container.register({
      [ContainerRegistrationKeys.LINK]: asValue(remoteLink),
      [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(remoteQuery),
      [ContainerRegistrationKeys.QUERY]: asValue(query),
    })
  })

  it("should not dismiss or create links on REPLACE when promotions are unchanged", async () => {
    await testUpdateCartPromotionsWorkflow(container).run({
      input: {
        id: "cart_1",
        promo_codes: ["CODE1", "CODE2"],
        action: PromotionActions.REPLACE,
      },
    })

    expect(remoteLink.dismiss).not.toHaveBeenCalled()
    expect(remoteLink.create).not.toHaveBeenCalled()
  })

  it("should only dismiss removed links and create added links on REPLACE", async () => {
    await testUpdateCartPromotionsWorkflow(container).run({
      input: {
        id: "cart_1",
        promo_codes: ["CODE1", "CODE3"],
        action: PromotionActions.REPLACE,
      },
    })

    expect(remoteLink.dismiss).toHaveBeenCalledWith([
      {
        [Modules.CART]: { cart_id: "cart_1" },
        [Modules.PROMOTION]: { promotion_id: "promo_2" },
      },
    ])
    expect(remoteLink.create).toHaveBeenCalledWith([
      {
        [Modules.CART]: { cart_id: "cart_1" },
        [Modules.PROMOTION]: { promotion_id: "promo_3" },
      },
    ])
  })
})
