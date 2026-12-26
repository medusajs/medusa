import { MedusaContainer } from "@medusajs/framework"
import { asValue, createContainer } from "@medusajs/framework/awilix"
import { MedusaModule } from "@medusajs/framework/modules-sdk"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createWorkflow, WorkflowResponse } from "@medusajs/workflows-sdk"
import { Writable } from "stream"
import { registerWorkflowEngine } from "../../steps/__fixtures__/workflow-engine"
import { exportCustomersStep } from "../../../customer/steps/export-customers"
import { exportInventoryItemsStep } from "../../../inventory/steps/export-inventory-items"
import { exportOrdersStep } from "../../../order/steps/export-orders"
import { exportProductsStep } from "../../../product/steps/export-products"

const makeStream = (fail: boolean) =>
  new Writable({
    highWaterMark: 1,
    write(_chunk, _encoding, callback) {
      setImmediate(() =>
        callback(
          fail
            ? Object.assign(new Error("ENOSPC: no space left on device"), {
                code: "ENOSPC",
              })
            : undefined
        )
      )
    },
  })

const makeContainer = (fail: boolean) => {
  const container = createContainer() as unknown as MedusaContainer
  const writeStream = makeStream(fail)
  const promise = new Promise((resolve, reject) => {
    writeStream.on("finish", () => resolve({ key: "file_1", url: "url" }))
    writeStream.on("error", reject)
  })
  promise.catch(() => {})

  const record = { id: "rec_1", title: "Record" }

  container.register(
    ContainerRegistrationKeys.QUERY,
    asValue({
      graph: async ({ pagination }) => ({
        data: pagination?.skip ? [] : [{ ...record }],
      }),
    })
  )
  container.register(
    Modules.FILE,
    asValue({
      getUploadStream: async () => ({ writeStream, promise, fileKey: "file_1" }),
      deleteFiles: async () => {},
    })
  )
  container.register(Modules.REGION, asValue({ listRegions: async () => [] }))
  container.register(
    Modules.STOCK_LOCATION,
    asValue({ listStockLocations: async () => [] })
  )

  return container
}

const steps = {
  products: () => exportProductsStep({ select: ["title"] } as any),
  inventory: () => exportInventoryItemsStep({ select: ["title"] } as any),
  orders: () => exportOrdersStep({ select: ["id"] }),
  "customers (json)": () =>
    exportCustomersStep({ select: ["email"], customer_ids: ["rec_1"] }),
  "customers (csv)": () =>
    exportCustomersStep({
      select: ["email"],
      customer_ids: ["rec_1"],
      format: "csv",
    }),
}

let workflowCount = 0

const run = async (step: () => any, fail: boolean) => {
  const workflow = createWorkflow(`export-stream-${workflowCount++}`, () => {
    return new WorkflowResponse(step())
  })

  const container = makeContainer(fail)
  await registerWorkflowEngine(container, workflow)

  let timeout: NodeJS.Timeout
  return Promise.race([
    workflow(container).run({ input: {}, throwOnError: false }),
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve("pending"), 1000)
    }),
  ]).finally(() => clearTimeout(timeout)) as Promise<any>
}

describe("export steps writing to the upload stream", () => {
  beforeAll(() => {
    jest.spyOn(MedusaModule, "isInstalled").mockReturnValue(true)
  })

  afterAll(() => {
    jest.restoreAllMocks()
  })

  it.each(Object.entries(steps))(
    "should fail the %s export when the stream errors while waiting for drain",
    async (_name, step) => {
      const result = await run(step, true)

      expect(result).not.toBe("pending")
      expect(result.errors[0].error.message).toContain("ENOSPC")
    }
  )

  it.each(Object.entries(steps))(
    "should complete the %s export under backpressure",
    async (_name, step) => {
      const result = await run(step, false)

      expect(result).not.toBe("pending")
      expect(result.errors).toEqual([])
      expect(result.result).toEqual(expect.objectContaining({ id: "file_1" }))
    }
  )
})
