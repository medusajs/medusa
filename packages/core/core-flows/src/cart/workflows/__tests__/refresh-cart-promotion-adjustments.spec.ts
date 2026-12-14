import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import {
  ComputedActions,
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { refreshCartPromotionAdjustmentsWorkflow } from "../refresh-cart-promotion-adjustments"

describe("refreshCartPromotionAdjustmentsWorkflow", () => {
  let container: MedusaContainer
  let promotionService: { computeActions: jest.Mock }
  let cartService: {
    addLineItemAdjustments: jest.Mock
    softDeleteLineItemAdjustments: jest.Mock
    addShippingMethodAdjustments: jest.Mock
    softDeleteShippingMethodAdjustments: jest.Mock
  }
  let remoteQuery: jest.Mock
  let remoteLink: { create: jest.Mock; dismiss: jest.Mock }
  let query: { graph: jest.Mock }

  beforeEach(() => {
    promotionService = {
      computeActions: jest.fn(async () => []),
    }
    cartService = {
      addLineItemAdjustments: jest.fn(async () => []),
      softDeleteLineItemAdjustments: jest.fn(async () => []),
      addShippingMethodAdjustments: jest.fn(async () => []),
      softDeleteShippingMethodAdjustments: jest.fn(async () => []),
    }
    remoteQuery = jest.fn(async () => [])
    remoteLink = {
      create: jest.fn(async () => []),
      dismiss: jest.fn(async () => []),
    }
    query = {
      graph: jest.fn(async () => ({ data: [] })),
    }

    container = createContainer() as unknown as MedusaContainer
    container.register({
      [Modules.PROMOTION]: asValue(promotionService),
      [Modules.CART]: asValue(cartService),
      [ContainerRegistrationKeys.REMOTE_QUERY]: asValue(remoteQuery),
      [ContainerRegistrationKeys.LINK]: asValue(remoteLink),
      [ContainerRegistrationKeys.QUERY]: asValue(query),
    })
  })

  it("should skip updateCartPromotionsStep when cart.promotions already matches computed codes", async () => {
    const { result } = await refreshCartPromotionAdjustmentsWorkflow(
      container
    ).run({
      input: {
        cart_id: "cart_1",
        cart: { id: "cart_1", promotions: [], items: [], shipping_methods: [] },
        promo_codes: [],
      },
    })

    expect(result).toEqual({
      skipped_promo_codes: [],
      has_item_adjustment_changes: false,
    })
    expect(remoteQuery).not.toHaveBeenCalled()
  })

  it("should run updateCartPromotionsStep when cart.promotions is not loaded", async () => {
    await refreshCartPromotionAdjustmentsWorkflow(container).run({
      input: {
        cart_id: "cart_1",
        cart: { id: "cart_1", items: [], shipping_methods: [] },
        promo_codes: [],
      },
    })

    expect(remoteQuery).toHaveBeenCalledTimes(1)
  })

  it("should report has_item_adjustment_changes when line item adjustments are added", async () => {
    promotionService.computeActions.mockResolvedValue([
      {
        action: ComputedActions.ADD_ITEM_ADJUSTMENT,
        item_id: "item_1",
        amount: 500,
        code: "SAVE5",
      },
    ])
    query.graph.mockResolvedValue({
      data: [{ id: "promo_1", code: "SAVE5" }],
    })

    const { result } = await refreshCartPromotionAdjustmentsWorkflow(
      container
    ).run({
      input: {
        cart_id: "cart_1",
        cart: { id: "cart_1", promotions: [], items: [], shipping_methods: [] },
        promo_codes: ["SAVE5"],
      },
    })

    expect(result.has_item_adjustment_changes).toBe(true)
    expect(remoteQuery).toHaveBeenCalledTimes(1)
  })
})
