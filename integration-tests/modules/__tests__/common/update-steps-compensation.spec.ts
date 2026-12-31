import {
  updateCartsStep,
  updateCustomerGroupsStep,
  updateCustomersStep,
  updateLineItemsStepWithSelector,
  updatePaymentCollectionStep,
  updateRegionsStep,
  updateReturnReasonsStep,
  updateSalesChannelsStep,
  updateStockLocationsStep,
  updateStoresStep,
  updateTaxRegionsStep,
} from "@medusajs/core-flows"
import {
  createStep,
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/utils"

jest.setTimeout(100000)

type Case = {
  module: string
  model: string
  relations?: string[]
  data: Record<string, any>
  updates: Record<string, any>[]
  step: any
  // Most steps accept a selector and an update
  toInput?: (id: string, update: Record<string, any>) => any
}

const metadata = { kept: "a", changed: "b" }
const metadataUpdates = [
  { metadata: { changed: "new" } },
  { metadata: { added: "new" } },
  { metadata: { changed: "" } },
  { metadata: null },
]
const address = {
  address_1: "Street 1",
  city: "Berlin",
  country_code: "de",
  postal_code: "10115",
}
const stockLocation = {
  module: Modules.STOCK_LOCATION,
  model: "StockLocation",
  relations: ["address"],
  step: updateStockLocationsStep,
}

const cases: Record<string, Case> = {
  updateCustomersStep: {
    module: Modules.CUSTOMER,
    model: "Customer",
    data: {
      email: "jane@test.com",
      first_name: "Jane",
      phone: "+15555550100",
      company_name: "Acme",
      metadata,
    },
    updates: [
      { email: "new@test.com" },
      { company_name: "New" },
      { last_name: "Doe" },
      ...metadataUpdates,
    ],
    step: updateCustomersStep,
  },
  "updateCustomersStep with empty metadata": {
    module: Modules.CUSTOMER,
    model: "Customer",
    data: { email: "jane@test.com", metadata: {} },
    updates: [{ metadata: { added: "new" } }],
    step: updateCustomersStep,
  },
  updateCustomerGroupsStep: {
    module: Modules.CUSTOMER,
    model: "CustomerGroup",
    data: { name: "Gold", metadata },
    updates: [{ name: "VIP" }, ...metadataUpdates],
    step: updateCustomerGroupsStep,
  },
  updatePaymentCollectionStep: {
    module: Modules.PAYMENT,
    model: "PaymentCollection",
    data: {
      amount: "100.12345678901234567",
      currency_code: "eur",
      metadata,
    },
    updates: [
      { amount: 390 },
      { amount: { value: "390", precision: 20 } },
      { amount: 390, currency_code: "usd" },
      ...metadataUpdates,
    ],
    step: updatePaymentCollectionStep,
  },
  updateRegionsStep: {
    module: Modules.REGION,
    model: "Region",
    relations: ["countries"],
    data: {
      name: "Europe",
      currency_code: "eur",
      automatic_taxes: true,
      countries: ["de", "fr"],
      metadata,
    },
    updates: [
      { name: "EU" },
      { automatic_taxes: false },
      { countries: ["it"] },
      ...metadataUpdates,
    ],
    step: updateRegionsStep,
  },
  updateReturnReasonsStep: {
    module: Modules.ORDER,
    model: "ReturnReason",
    data: {
      value: "damaged",
      label: "Damaged",
      description: "Item is damaged",
      metadata,
    },
    updates: [{ label: "New" }, ...metadataUpdates],
    step: updateReturnReasonsStep,
  },
  updateSalesChannelsStep: {
    module: Modules.SALES_CHANNEL,
    model: "SalesChannel",
    data: { name: "Webshop", description: "Website", metadata },
    updates: [
      { description: "New" },
      { is_disabled: true },
      ...metadataUpdates,
    ],
    step: updateSalesChannelsStep,
  },
  updateStockLocationsStep: {
    ...stockLocation,
    data: { name: "Warehouse", address, metadata },
    updates: [
      { name: "New" },
      { address: { ...address, address_1: "New" } },
      { address: { address_1: "New", country_code: "de" } },
      ...metadataUpdates,
    ],
  },
  "updateStockLocationsStep without an address or metadata": {
    ...stockLocation,
    data: { name: "Warehouse" },
    updates: [{ address }, { metadata: { added: "new" } }],
  },
  updateStoresStep: {
    module: Modules.STORE,
    model: "Store",
    relations: ["supported_currencies"],
    data: {
      name: "Store",
      supported_currencies: [
        { currency_code: "eur", is_default: true },
        { currency_code: "usd" },
      ],
      metadata,
    },
    updates: [
      { name: "New" },
      { supported_currencies: [{ currency_code: "dkk", is_default: true }] },
      ...metadataUpdates,
    ],
    step: updateStoresStep,
  },
  updateTaxRegionsStep: {
    module: Modules.TAX,
    model: "TaxRegion",
    data: { country_code: "de", metadata },
    updates: [{ provider_id: "tp_system" }, ...metadataUpdates],
    step: updateTaxRegionsStep,
    toInput: (id, update) => [{ id, ...update }],
  },
  updateCartsStep: {
    module: Modules.CART,
    model: "Cart",
    data: { currency_code: "eur", email: "jane@test.com", metadata },
    updates: [{ email: "new@test.com" }, ...metadataUpdates],
    step: updateCartsStep,
    toInput: (id, update) => [{ id, ...update }],
  },
  updateLineItemsStepWithSelector: {
    module: Modules.CART,
    model: "LineItem",
    data: { title: "Shirt", quantity: 1, unit_price: 5, metadata },
    updates: [{ quantity: 2 }, ...metadataUpdates],
    step: updateLineItemsStepWithSelector,
    toInput: (id, data) => ({ selector: { id }, data }),
  },
}

const failStep = createStep("fail-after-update", async () => {
  throw new Error("Failed after the update")
})

// Restored relations can be recreated, so only their data is compared
const IGNORED_FIELDS = [
  "created_at",
  "updated_at",
  "address_id",
  "store_id",
] as const

const normalize = (value: any, isRoot = true): any => {
  if (Array.isArray(value)) {
    return value
      .map((item) => normalize(item, false))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !IGNORED_FIELDS.includes(key as any) && (isRoot || key !== "id")
        )
        .map(([key, nested]) => [key, normalize(nested, false)])
    )
  }

  return value
}

medusaIntegrationTestRunner({
  testSuite: ({ getContainer }) => {
    describe("Update steps compensation", () => {
      const createEntity = async ({ module, model, data }: Case) => {
        const service: any = getContainer().resolve(module)

        if (model === "LineItem") {
          const cart = await service.createCarts({
            currency_code: "eur",
            items: [data],
          })
          return (await service.listLineItems({ cart_id: cart.id }))[0]
        }

        return (await service[`create${model}s`]([data]))[0]
      }

      for (const [name, testCase] of Object.entries(cases)) {
        const { module, model, relations = [], step } = testCase
        const toInput =
          testCase.toInput ??
          ((id: string, update: any) => ({ selector: { id }, update }))

        const workflow = createWorkflow(
          `update-and-fail-${name.replace(/\W/g, "-")}`,
          (input: any) => {
            const updated = step(input)
            failStep()
            return new WorkflowResponse(updated)
          }
        )

        it(`${name} should restore the entity`, async () => {
          const service: any = getContainer().resolve(module)
          const { id } = await createEntity(testCase)
          const retrieve = async () =>
            normalize(await service[`retrieve${model}`](id, { relations }))

          const before = await retrieve()

          for (const update of testCase.updates) {
            const { errors, transaction } = await workflow(getContainer()).run({
              input: toInput(id, update),
              throwOnError: false,
            })

            // The update is included to tell which one failed
            expect({
              update,
              errors: errors.map((e) => e.error.message),
              state: transaction.getState(),
              entity: await retrieve(),
            }).toEqual({
              update,
              errors: ["Failed after the update"],
              state: "reverted",
              entity: before,
            })
          }
        })
      }

      it("updatePaymentCollectionStep should not restore the status", async () => {
        const service: any = getContainer().resolve(Modules.PAYMENT)
        const { id } = await createEntity(cases.updatePaymentCollectionStep)

        const { transaction } = await createWorkflow(
          "update-payment-collection-status-and-fail",
          (input: any) => {
            const updated = updatePaymentCollectionStep(input)
            failStep()
            return new WorkflowResponse(updated)
          }
        )(getContainer()).run({
          input: { selector: { id }, update: { status: "canceled" } },
          throwOnError: false,
        })

        expect(transaction.getState()).toEqual("reverted")
        expect(await service.retrievePaymentCollection(id)).toEqual(
          expect.objectContaining({ status: "canceled", currency_code: "eur" })
        )
      })

      it("should not touch the fields that the update didn't set", async () => {
        const service: any = getContainer().resolve(Modules.CUSTOMER)
        const { id } = await createEntity(cases.updateCustomersStep)

        const changeNameAndFail = createStep(
          "change-name-and-fail",
          async () => {
            await service.updateCustomers(id, { first_name: "Concurrent" })
            throw new Error("Failed after the update")
          }
        )

        await createWorkflow("update-customer-and-fail", (input: any) => {
          const updated = updateCustomersStep(input)
          changeNameAndFail()
          return new WorkflowResponse(updated)
        })(getContainer()).run({
          input: { selector: { id }, update: { email: "new@test.com" } },
          throwOnError: false,
        })

        expect(await service.retrieveCustomer(id)).toEqual(
          expect.objectContaining({
            email: "jane@test.com",
            first_name: "Concurrent",
          })
        )
      })
    })
  },
})
