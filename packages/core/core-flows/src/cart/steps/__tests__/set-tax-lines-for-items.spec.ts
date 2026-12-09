import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import { Modules } from "@medusajs/framework/utils"
import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { setTaxLinesForItemsStep } from "../set-tax-lines-for-items"

const testSetTaxLinesWorkflow = createWorkflow(
  "test-set-tax-lines-for-items-step",
  (input: { cart: any; item_tax_lines: any[]; shipping_tax_lines: any[] }) => {
    const res = setTaxLinesForItemsStep(input)
    return new WorkflowResponse(res)
  }
)

describe("setTaxLinesForItemsStep", () => {
  let container: MedusaContainer
  let cartService: {
    listLineItemTaxLines: jest.Mock
    listShippingMethodTaxLines: jest.Mock
    setLineItemTaxLines: jest.Mock
    setShippingMethodTaxLines: jest.Mock
  }

  beforeEach(() => {
    cartService = {
      listLineItemTaxLines: jest.fn(async () => []),
      listShippingMethodTaxLines: jest.fn(async () => []),
      setLineItemTaxLines: jest.fn(async () => []),
      setShippingMethodTaxLines: jest.fn(async () => []),
    }

    container = createContainer() as unknown as MedusaContainer
    container.register({
      [Modules.CART]: asValue(cartService),
    })
  })

  it("should skip setShippingMethodTaxLines when cart has no shipping methods and no shipping tax lines", async () => {
    await testSetTaxLinesWorkflow(container).run({
      input: {
        cart: { id: "cart_1", items: [{ id: "item_1" }], shipping_methods: [] },
        item_tax_lines: [
          {
            line_item_id: "item_1",
            code: "VAT",
            rate: 10,
            name: "VAT",
            provider_id: "system",
          },
        ],
        shipping_tax_lines: [],
      },
    })

    expect(cartService.setLineItemTaxLines).toHaveBeenCalledTimes(1)
    expect(cartService.setShippingMethodTaxLines).not.toHaveBeenCalled()
  })

  it("should still clear shipping tax lines when cart has shipping methods", async () => {
    await testSetTaxLinesWorkflow(container).run({
      input: {
        cart: {
          id: "cart_1",
          items: [],
          shipping_methods: [{ id: "sm_1" }],
        },
        item_tax_lines: [],
        shipping_tax_lines: [],
      },
    })

    expect(cartService.setLineItemTaxLines).not.toHaveBeenCalled()
    expect(cartService.setShippingMethodTaxLines).toHaveBeenCalledWith(
      "cart_1",
      []
    )
  })
})
