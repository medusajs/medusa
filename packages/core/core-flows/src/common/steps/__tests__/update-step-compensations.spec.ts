import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import { Modules } from "@medusajs/framework/utils"
import {
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import { updateCartsStep } from "../../../cart/steps/update-carts"
import { updateCustomerGroupsStep } from "../../../customer-group/steps/update-customer-groups"
import { updateCustomersStep } from "../../../customer/steps/update-customers"
import { updateLineItemsStepWithSelector } from "../../../line-item/steps/update-line-items"
import { updatePaymentCollectionStep } from "../../../payment-collection/steps/update-payment-collection"
import { updateRegionsStep } from "../../../region/steps/update-regions"
import { updateReturnReasonsStep } from "../../../return-reason/steps/update-return-reasons"
import { updateSalesChannelsStep } from "../../../sales-channel/steps/update-sales-channels"
import { updateStockLocationsStep } from "../../../stock-location/steps/update-stock-locations"
import { updateStoresStep } from "../../../store/steps/update-stores"
import { updateTaxRegionsStep } from "../../../tax/steps/update-tax-regions"

const failStep = createStep("fail-after-update-step", async () => {
  throw new Error("simulated failure")
})

const makeRollbackWorkflow = <TInput>(name: string, stepFn: (input: TInput) => any) =>
  createWorkflow(name, (input: TInput) => {
    const res = stepFn(input)
    failStep()
    return new WorkflowResponse(res)
  })

describe("update*Step compensations (#17500)", () => {
  let container: MedusaContainer

  beforeEach(() => {
    container = createContainer() as unknown as MedusaContainer
  })

  it("updateCustomersStep snapshots required fields and root metadata, and strips undefined on rollback", async () => {
    const service = {
      listCustomers: jest.fn(async () => [
        {
          id: "cus_1",
          email: "old@example.com",
          first_name: "Jane",
          last_name: "Doe",
          phone: "+15555550100",
          metadata: { loyalty_tier: "gold" },
        },
      ]),
      updateCustomers: jest.fn(async () => []),
    }
    container.register({ [Modules.CUSTOMER]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-customers-rollback",
      updateCustomersStep
    )
    const { transaction } = await wf(container).run({
      input: {
        selector: { id: "cus_1" },
        update: { metadata: { loyalty_tier: "platinum" } },
      },
      throwOnError: false,
    })

    expect(transaction.getState()).toBe("reverted")
    const [, options] = service.listCustomers.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining([
        "id",
        "first_name",
        "last_name",
        "email",
        "phone",
        "metadata",
      ])
    )
    expect(options.select).not.toContain("metadata.loyalty_tier")
    expect(service.updateCustomers).toHaveBeenLastCalledWith("cus_1", {
      first_name: "Jane",
      last_name: "Doe",
      email: "old@example.com",
      phone: "+15555550100",
      metadata: { loyalty_tier: "gold" },
    })
  })

  it("updateCustomerGroupsStep snapshots name and root metadata", async () => {
    const service = {
      listCustomerGroups: jest.fn(async () => [
        { id: "cusgroup_1", name: "VIP", metadata: { k: "v" } },
      ]),
      updateCustomerGroups: jest.fn(async () => []),
    }
    container.register({ [Modules.CUSTOMER]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-customer-groups-rollback",
      updateCustomerGroupsStep
    )
    await wf(container).run({
      input: {
        selector: { id: "cusgroup_1" },
        update: { metadata: { k: "changed" } },
      },
      throwOnError: false,
    })

    const [, options] = service.listCustomerGroups.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining(["id", "name", "metadata"])
    )
    expect(options.select).not.toContain("metadata.k")
    expect(service.updateCustomerGroups).toHaveBeenLastCalledWith(
      "cusgroup_1",
      { name: "VIP", metadata: { k: "v" } }
    )
  })

  it("updatePaymentCollectionStep snapshots root amount, currency_code, and metadata for object amount updates without JSON round-tripping amount", async () => {
    const bigAmount = { value: "690", precision: 20 }
    const service = {
      listPaymentCollections: jest.fn(async () => [
        {
          id: "paycol_1",
          amount: bigAmount,
          currency_code: "eur",
          metadata: { k: "v" },
        },
      ]),
      updatePaymentCollections: jest.fn(async () => []),
      upsertPaymentCollections: jest.fn(async () => []),
    }
    container.register({ [Modules.PAYMENT]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-paycol-rollback",
      updatePaymentCollectionStep
    )
    await wf(container).run({
      input: {
        selector: { id: "paycol_1" },
        update: { amount: { value: "390", precision: 20 } as any },
      },
      throwOnError: false,
    })

    const [, options] = service.listPaymentCollections.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining(["id", "amount", "currency_code", "metadata"])
    )
    expect(options.select).not.toContain("amount.value")
    expect(options.select).not.toContain("amount.precision")
    expect(options.relations).not.toContain("amount")
    expect(service.upsertPaymentCollections).toHaveBeenCalledWith([
      {
        id: "paycol_1",
        amount: bigAmount,
        currency_code: "eur",
        metadata: { k: "v" },
      },
    ])
    const restored = service.upsertPaymentCollections.mock.calls[0][0][0]
    expect(restored.amount).toBe(bigAmount)
  })

  it("updateRegionsStep snapshots required fields and root metadata without setting undefined countries", async () => {
    const service = {
      listRegions: jest.fn(async () => [
        {
          id: "reg_1",
          name: "EU",
          currency_code: "eur",
          metadata: { k: "v" },
        },
      ]),
      updateRegions: jest.fn(async () => []),
      upsertRegions: jest.fn(async () => []),
    }
    container.register({ [Modules.REGION]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-regions-rollback",
      updateRegionsStep
    )
    await wf(container).run({
      input: {
        selector: { id: "reg_1" },
        update: { metadata: { k: "changed" } },
      },
      throwOnError: false,
    })

    const [, options] = service.listRegions.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining(["id", "name", "currency_code", "metadata"])
    )
    expect(options.select).not.toContain("metadata.k")
    expect(service.upsertRegions).toHaveBeenCalledWith([
      {
        id: "reg_1",
        name: "EU",
        currency_code: "eur",
        metadata: { k: "v" },
      },
    ])
  })

  it("updateReturnReasonsStep snapshots value, label, description, and root metadata", async () => {
    const service = {
      listReturnReasons: jest.fn(async () => [
        {
          id: "rr_1",
          value: "damaged",
          label: "Damaged",
          description: "Item arrived damaged",
          metadata: { k: "v" },
        },
      ]),
      updateReturnReasons: jest.fn(async () => []),
    }
    container.register({ [Modules.ORDER]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-return-reasons-rollback",
      updateReturnReasonsStep
    )
    await wf(container).run({
      input: {
        selector: { id: "rr_1" },
        update: { label: "Broken" },
      },
      throwOnError: false,
    })

    const [, options] = service.listReturnReasons.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining(["id", "value", "label", "description", "metadata"])
    )
    expect(service.updateReturnReasons).toHaveBeenLastCalledWith("rr_1", {
      value: "damaged",
      label: "Damaged",
      description: "Item arrived damaged",
      metadata: { k: "v" },
    })
  })

  it("updateSalesChannelsStep snapshots required fields and root metadata", async () => {
    const service = {
      listSalesChannels: jest.fn(async () => [
        {
          id: "sc_1",
          name: "Default",
          description: "Primary channel",
          is_disabled: false,
          metadata: { k: "v" },
        },
      ]),
      updateSalesChannels: jest.fn(async () => []),
      upsertSalesChannels: jest.fn(async () => []),
    }
    container.register({ [Modules.SALES_CHANNEL]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-sales-channels-rollback",
      updateSalesChannelsStep
    )
    await wf(container).run({
      input: {
        selector: { id: "sc_1" },
        update: { description: "Updated" },
      },
      throwOnError: false,
    })

    const [, options] = service.listSalesChannels.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining([
        "id",
        "name",
        "description",
        "is_disabled",
        "metadata",
      ])
    )
    expect(service.upsertSalesChannels).toHaveBeenCalledWith([
      {
        id: "sc_1",
        name: "Default",
        description: "Primary channel",
        is_disabled: false,
        metadata: { k: "v" },
      },
    ])
  })

  it("updateStockLocationsStep snapshots name and root metadata", async () => {
    const service = {
      listStockLocations: jest.fn(async () => [
        { id: "sloc_1", name: "Main warehouse", metadata: { k: "v" } },
      ]),
      updateStockLocations: jest.fn(async () => []),
      upsertStockLocations: jest.fn(async () => []),
    }
    container.register({ [Modules.STOCK_LOCATION]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-stock-locations-rollback",
      updateStockLocationsStep
    )
    await wf(container).run({
      input: {
        selector: { id: "sloc_1" },
        update: { metadata: { k: "changed" } },
      },
      throwOnError: false,
    })

    const [, options] = service.listStockLocations.mock.calls[0]
    expect(options.select).toEqual(
      expect.arrayContaining(["id", "name", "metadata"])
    )
    expect(options.select).not.toContain("metadata.k")
    expect(service.upsertStockLocations).toHaveBeenCalledWith([
      { id: "sloc_1", name: "Main warehouse", metadata: { k: "v" } },
    ])
  })

  it("updateStoresStep snapshots root metadata and strips undefined on rollback", async () => {
    const service = {
      listStores: jest.fn(async () => [
        { id: "store_1", metadata: { k: "v" } },
      ]),
      updateStores: jest.fn(async () => []),
      upsertStores: jest.fn(async () => []),
    }
    container.register({ [Modules.STORE]: asValue(service) })

    const wf = makeRollbackWorkflow(
      "test-update-stores-rollback",
      updateStoresStep
    )
    await wf(container).run({
      input: {
        selector: { id: "store_1" },
        update: { metadata: { k: "changed" } },
      },
      throwOnError: false,
    })

    const [, options] = service.listStores.mock.calls[0]
    expect(options.select).toEqual(expect.arrayContaining(["id", "metadata"]))
    expect(options.select).not.toContain("metadata.k")
    expect(service.upsertStores).toHaveBeenCalledWith([
      { id: "store_1", metadata: { k: "v" } },
    ])
  })

  it("updateCartsStep, updateLineItemsStepWithSelector, and updateTaxRegionsStep keep root metadata in selects", async () => {
    const cartService = {
      listCarts: jest.fn(async () => [{ id: "cart_1", metadata: { k: "v" } }]),
      listAddresses: jest.fn(async () => []),
      updateAddresses: jest.fn(async () => []),
      updateCarts: jest.fn(async () => []),
      listLineItems: jest.fn(async () => [
        { id: "item_1", metadata: { k: "v" } },
      ]),
      updateLineItems: jest.fn(async () => []),
    }
    const taxService = {
      listTaxRegions: jest.fn(async () => [
        { id: "txreg_1", metadata: { k: "v" } },
      ]),
      updateTaxRegions: jest.fn(async () => []),
    }
    container.register({
      [Modules.CART]: asValue(cartService),
      [Modules.TAX]: asValue(taxService),
    })

    await makeRollbackWorkflow(
      "test-update-carts-meta",
      updateCartsStep
    )(container).run({
      input: [{ id: "cart_1", metadata: { k: "changed" } }],
      throwOnError: false,
    })
    expect(cartService.listCarts.mock.calls[0][1].select).toContain("metadata")
    expect(cartService.listCarts.mock.calls[0][1].select).not.toContain(
      "metadata.k"
    )

    await makeRollbackWorkflow(
      "test-update-line-items-meta",
      updateLineItemsStepWithSelector
    )(container).run({
      input: {
        selector: { id: "item_1" },
        data: { metadata: { k: "changed" } },
      },
      throwOnError: false,
    })
    expect(cartService.listLineItems.mock.calls[0][1].select).toContain(
      "metadata"
    )
    expect(cartService.listLineItems.mock.calls[0][1].select).not.toContain(
      "metadata.k"
    )
    expect(cartService.updateLineItems).toHaveBeenLastCalledWith("item_1", {
      metadata: { k: "v" },
    })

    await makeRollbackWorkflow(
      "test-update-tax-regions-meta",
      updateTaxRegionsStep
    )(container).run({
      input: [{ id: "txreg_1", metadata: { k: "changed" } }],
      throwOnError: false,
    })
    expect(taxService.listTaxRegions.mock.calls[0][1].select).toContain(
      "metadata"
    )
    expect(taxService.listTaxRegions.mock.calls[0][1].select).not.toContain(
      "metadata.k"
    )
    expect(taxService.updateTaxRegions).toHaveBeenLastCalledWith([
      { id: "txreg_1", metadata: { k: "v" } },
    ])
  })
})
