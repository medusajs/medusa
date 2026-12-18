import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import { MathBN, Modules } from "@medusajs/framework/utils"
import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  confirmInventoryStep,
  ConfirmVariantInventoryStepInput,
} from "../confirm-inventory"

const testConfirmInventoryWorkflow = createWorkflow(
  "test-confirm-inventory-step",
  (input: ConfirmVariantInventoryStepInput) => {
    const res = confirmInventoryStep(input)
    return new WorkflowResponse(res)
  }
)

describe("confirmInventoryStep", () => {
  let container: MedusaContainer
  let inventoryService: { confirmInventory: jest.Mock }

  beforeEach(() => {
    inventoryService = {
      confirmInventory: jest.fn(async (_id, _locationIds, quantity) =>
        MathBN.lte(quantity, 10)
      ),
    }

    container = createContainer() as unknown as MedusaContainer
    container.register({
      [Modules.INVENTORY]: asValue(inventoryService),
    })
  })

  it("should confirm the inventory of a single item within stock", async () => {
    const { errors } = await testConfirmInventoryWorkflow(container).run({
      input: {
        items: [
          {
            inventory_item_id: "iitem_1",
            required_quantity: 1,
            allow_backorder: false,
            quantity: 10,
            location_ids: ["sloc_1"],
          },
        ],
      },
      throwOnError: false,
    })

    expect(errors).toHaveLength(0)
  })

  it("should check the combined quantity of items sharing an inventory item", async () => {
    const { errors } = await testConfirmInventoryWorkflow(container).run({
      input: {
        items: [
          {
            inventory_item_id: "iitem_1",
            required_quantity: 1,
            allow_backorder: false,
            quantity: 10,
            location_ids: ["sloc_1"],
          },
          {
            inventory_item_id: "iitem_1",
            required_quantity: 2,
            allow_backorder: false,
            quantity: 1,
            location_ids: ["sloc_1"],
          },
        ],
      },
      throwOnError: false,
    })

    expect(errors[0]?.error.message).toEqual(
      "Some variant does not have the required inventory"
    )
  })

  it("should not count backordered items towards the combined quantity", async () => {
    const { errors } = await testConfirmInventoryWorkflow(container).run({
      input: {
        items: [
          {
            inventory_item_id: "iitem_1",
            required_quantity: 1,
            allow_backorder: false,
            quantity: 10,
            location_ids: ["sloc_1"],
          },
          {
            inventory_item_id: "iitem_1",
            required_quantity: 1,
            allow_backorder: true,
            quantity: 5,
            location_ids: ["sloc_1"],
          },
        ],
      },
      throwOnError: false,
    })

    expect(errors).toHaveLength(0)
  })
})
