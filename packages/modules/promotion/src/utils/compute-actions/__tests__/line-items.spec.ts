import { getComputedActionsForItems } from "../line-items"

describe("getComputedActionsForItems", () => {
  const buildPromotion = (type: "percentage" | "fixed", value: number) =>
    ({
      code: "EACH",
      type: "standard",
      application_method: {
        type,
        target_type: "items",
        value,
        allocation: "each",
        max_quantity: 1,
      },
    }) as any

  const buildItem = (id: string, variantId: string, quantity: number) => ({
    id,
    variant_id: variantId,
    quantity,
    subtotal: 100 * quantity,
    original_total: 100 * quantity,
    is_discountable: true,
  })

  const totalDiscount = (actions: any[]) =>
    actions.reduce((acc, action) => acc + Number(action.amount), 0)

  it("should share max_quantity between line items of the same variant", () => {
    const items = [1, 2, 3, 4, 5].map((i) =>
      buildItem(`item_${i}`, "variant_1", 1)
    )

    const result = getComputedActionsForItems(
      buildPromotion("percentage", 90),
      items as any,
      new Map()
    )

    expect(result).toHaveLength(1)
    expect(totalDiscount(result)).toEqual(90)
  })

  it("should share a fixed max_quantity between line items of the same variant", () => {
    const items = [
      buildItem("item_1", "variant_1", 1),
      buildItem("item_2", "variant_1", 2),
    ]

    const result = getComputedActionsForItems(
      {
        ...buildPromotion("fixed", 30),
        application_method: {
          ...buildPromotion("fixed", 30).application_method,
          max_quantity: 2,
        },
      },
      items as any,
      new Map()
    )

    expect(totalDiscount(result)).toEqual(60)
  })

  it("should apply max_quantity to each variant separately", () => {
    const items = [
      buildItem("item_1", "variant_1", 3),
      buildItem("item_2", "variant_2", 3),
    ]

    const result = getComputedActionsForItems(
      buildPromotion("percentage", 90),
      items as any,
      new Map()
    )

    expect(result).toHaveLength(2)
    expect(totalDiscount(result)).toEqual(180)
  })

  describe("once allocation", () => {
    const oncePromotion = {
      code: "ONCE",
      type: "standard",
      application_method: {
        type: "fixed",
        target_type: "items",
        value: 20,
        allocation: "once",
        max_quantity: 4,
      },
    } as any

    const buildPricedItem = (
      id: string,
      variantId: string,
      quantity: number,
      unitPrice: number
    ) => ({
      ...buildItem(id, variantId, quantity),
      subtotal: unitPrice * quantity,
      original_total: unitPrice * quantity,
    })

    it("should use the quota of fully discounted units", () => {
      const items = [
        buildPricedItem("cheap", "variant_cheap", 4, 30),
        buildPricedItem("expensive", "variant_expensive", 4, 100),
      ]
      const applied = new Map([
        ["cheap", 90],
        ["expensive", 90],
      ])

      const result = getComputedActionsForItems(
        oncePromotion,
        items as any,
        applied
      )

      expect(totalDiscount(result)).toEqual(30)
    })

    it("should not discount more when a variant is split over several line items", () => {
      const items = [
        buildPricedItem("cheap_a", "variant_cheap", 2, 30),
        buildPricedItem("cheap_b", "variant_cheap", 2, 30),
        buildPricedItem("expensive", "variant_expensive", 4, 100),
      ]
      const applied = new Map([
        ["cheap_a", 60],
        ["cheap_b", 30],
        ["expensive", 90],
      ])

      const result = getComputedActionsForItems(
        oncePromotion,
        items as any,
        applied
      )

      expect(totalDiscount(result)).toEqual(30)
      expect(result.map((action: any) => action.item_id)).toEqual(["cheap_b"])
    })
  })
})
