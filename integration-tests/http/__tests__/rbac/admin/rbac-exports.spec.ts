import { IEventBusModuleService } from "@medusajs/types"
import {
  CommonEvents,
  Modules,
  PolicyOperation,
} from "@medusajs/framework/utils"
import {
  TestEventUtils,
  medusaIntegrationTestRunner,
} from "@medusajs/test-utils"
import fs from "fs/promises"
import { csv2json } from "json-2-csv"
import os from "os"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import { createOrderSeeder } from "../../fixtures/order"

jest.setTimeout(100000)

process.env.ENABLE_RBAC_MODULE = "true"

const readExportFile = async (filePath: string) => {
  const asLocalPath = filePath.replace("http://localhost:9000", os.tmpdir())
  const fileContent = await fs.readFile(asLocalPath, { encoding: "utf-8" })
  // The directory is shared with the specs running in parallel
  await fs.rm(asLocalPath, { force: true })
  return fileContent
}

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api, dbUtils }) => {
    let container
    let eventBus: IEventBusModuleService

    const loginWithPolicies = async (
      email: string,
      resources: string[]
    ): Promise<{ headers: Record<string, string>; userId: string }> => {
      const rbacModule = container.resolve(Modules.RBAC)

      const policies = await rbacModule.listRbacPolicies({
        resource: resources,
        operation: PolicyOperation.read,
      })
      const [role] = await rbacModule.createRbacRoles([{ name: email }])
      await rbacModule.createRbacRolePolicies(
        policies.map((policy) => ({ role_id: role.id, policy_id: policy.id }))
      )

      const { user } = await createAdminUser(
        dbConnection,
        { headers: { "x-medusa-access-token": "test_token" } },
        container,
        { email, roles: [role.id] }
      )
      const loginResponse = await api.post("/auth/user/emailpass", {
        email,
        password: "somepassword",
      })

      return {
        headers: { authorization: `Bearer ${loginResponse.data.token}` },
        userId: user.id,
      }
    }

    const runExport = async (
      url: string,
      body: Record<string, unknown>,
      email: string,
      resources: string[]
    ) => {
      const { headers, userId } = await loginWithPolicies(email, resources)

      const notificationCreated = TestEventUtils.waitSubscribersExecution(
        `${Modules.NOTIFICATION}.notification.${CommonEvents.CREATED}`,
        eventBus
      )
      const res = await api.post(url, body, { headers })
      expect(res.status).toEqual(202)
      await notificationCreated

      const [notification] = await container
        .resolve(Modules.NOTIFICATION)
        .listNotifications({ to: userId })

      expect(notification.data.file).toBeDefined()
      return readExportFile(notification.data.file.url)
    }

    beforeAll(async () => {
      container = getContainer()
      eventBus = container.resolve(Modules.EVENT_BUS)
      await createAdminUser(dbConnection, adminHeaders, container)
      await dbUtils.snapshot()
    })

    afterEach(() => {
      ;(eventBus as any).eventEmitter_.removeAllListeners()
    })

    afterAll(() => {
      delete process.env.ENABLE_RBAC_MODULE
    })

    it("should not export customer relations the actor can't read", async () => {
      const customer = (
        await api.post(
          "/admin/customers",
          { email: "jane@example.com", first_name: "Jane" },
          adminHeaders
        )
      ).data.customer
      await api.post(
        `/admin/customers/${customer.id}/addresses`,
        { address_1: "123 Main St", city: "Berlin", country_code: "de" },
        adminHeaders
      )

      const restricted = JSON.parse(
        await runExport(
          `/admin/customers/export?id=${customer.id}`,
          { format: "json" },
          "customer-reader@medusa.js",
          ["customer"]
        )
      )

      expect(restricted).toEqual([
        expect.objectContaining({
          id: customer.id,
          email: "jane@example.com",
        }),
      ])
      expect(restricted[0]).not.toHaveProperty("addresses")
      expect(restricted[0]).not.toHaveProperty("groups")
      expect(restricted[0]).not.toHaveProperty("orders")

      const allowed = JSON.parse(
        await runExport(
          `/admin/customers/export?id=${customer.id}`,
          { format: "json" },
          "customer-address-reader@medusa.js",
          ["customer", "customer_address"]
        )
      )

      expect(allowed[0].addresses).toEqual([
        expect.objectContaining({ address_1: "123 Main St" }),
      ])
    })

    it("should not export the customer and addresses of orders to an order-only role", async () => {
      const { order } = await createOrderSeeder({ api, container })

      const [row] = csv2json(
        await runExport(
          `/admin/orders/export?id=${order.id}`,
          {},
          "order-reader@medusa.js",
          ["order"]
        )
      ) as Record<string, unknown>[]

      expect(row.Order_ID).toEqual(order.id)
      expect(row["Customer Email"]).toEqual("")
      expect(row["Customer ID"]).toEqual("")
    })

    it("should not export inventory levels to a role without inventory_level:read", async () => {
      const location = (
        await api.post(
          "/admin/stock-locations",
          { name: "Warehouse" },
          adminHeaders
        )
      ).data.stock_location
      const item = (
        await api.post(
          "/admin/inventory-items",
          {
            sku: "SHIRT",
            location_levels: [
              { location_id: location.id, stocked_quantity: 10 },
            ],
          },
          adminHeaders
        )
      ).data.inventory_item

      const [row] = csv2json(
        await runExport(
          `/admin/inventory-items/export?id=${item.id}`,
          {},
          "inventory-reader@medusa.js",
          ["inventory_item"]
        )
      ) as Record<string, unknown>[]

      expect(row["Item Id"]).toEqual(item.id)
      expect(row["Location [Warehouse] Stocked Quantity"]).toEqual("")
    })
  },
})
