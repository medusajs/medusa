import {
  prepareShippingMethod,
  prepareShippingMethodUpdate,
} from "../prepare-shipping-method"

describe("prepareShippingMethod", () => {
  const baseData = {
    shippingOptions: [
      {
        id: "so_123",
        name: "Standard",
        data: {},
        calculated_price: {
          calculated_amount: 10,
          is_calculated_price_tax_inclusive: false,
        },
      },
    ],
    orderChange: { version: 2 },
    relatedEntity: { order_id: "order_123" },
  }

  it("should include the input metadata and description in the shipping method", () => {
    const result = prepareShippingMethod()({
      ...baseData,
      input: {
        shipping_option_id: "so_123",
        description: "Leave at the door",
        metadata: { delivery_option: "pickup" },
      },
    })

    expect(result).toEqual(
      expect.objectContaining({
        shipping_option_id: "so_123",
        amount: 10,
        description: "Leave at the door",
        metadata: { delivery_option: "pickup" },
      })
    )
  })

  it("should include the input metadata and description for a related entity", () => {
    const result = prepareShippingMethod("return_id")({
      ...baseData,
      relatedEntity: { id: "return_123", order_id: "order_123" },
      input: {
        return_id: "return_123",
        shipping_option_id: "so_123",
        description: "Return label",
        metadata: { carrier: "ups" },
      },
    })

    expect(result).toEqual(
      expect.objectContaining({
        return_id: "return_123",
        description: "Return label",
        metadata: { carrier: "ups" },
      })
    )
  })

  it.each([null, undefined, { calculated_amount: null }])(
    "should throw a descriptive error when the option's price is %p",
    (calculated_price) => {
      expect(() =>
        prepareShippingMethod("exchange_id")({
          ...baseData,
          shippingOptions: [{ id: "so_123", name: "Return", calculated_price }],
          relatedEntity: { id: "exchange_123", order_id: "order_123" },
          input: { shipping_option_id: "so_123" },
        })
      ).toThrow("Shipping option Return does not have a price for this order")
    }
  )

  it("should use the custom price when the option doesn't have a price", () => {
    const result = prepareShippingMethod()({
      ...baseData,
      shippingOptions: [
        { id: "so_123", name: "Return", calculated_price: null },
      ],
      customPrice: 5,
      input: { shipping_option_id: "so_123" },
    })

    expect(result).toEqual(
      expect.objectContaining({ amount: 5, is_custom_amount: true })
    )
  })

  it("should accept an option with a price of zero", () => {
    const result = prepareShippingMethod()({
      ...baseData,
      shippingOptions: [
        {
          id: "so_123",
          name: "Return",
          calculated_price: { calculated_amount: 0 },
        },
      ],
      input: { shipping_option_id: "so_123" },
    })

    expect(result.amount).toBe(0)
  })
})

describe("prepareShippingMethodUpdate", () => {
  it("should throw a descriptive error when resetting to an option without a price", () => {
    expect(() =>
      prepareShippingMethodUpdate({
        input: { action_id: "act_123", data: { custom_amount: null } },
        orderChange: { actions: [{ id: "act_123", reference_id: "osm_123" }] },
        shippingOptions: [
          { id: "so_123", name: "Return", calculated_price: null },
        ],
      })
    ).toThrow("Shipping option Return does not have a price for this order")
  })
})
