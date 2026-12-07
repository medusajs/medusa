import { Modules, PromotionType } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Promotion customer rules with RBAC", () => {
      const promotionReaderHeaders = { headers: {} }
      const customerReaderHeaders = { headers: {} }
      let customer
      let promotion

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [promotionReader, customerReader] =
          await rbacModule.createRbacRoles([
            { name: "Promotion Reader" },
            { name: "Promotion and Customer Reader" },
          ])
        const policies = await rbacModule.listRbacPolicies({
          key: ["promotion:read", "customer:read"],
        })
        const policyId = (key: string) =>
          policies.find((policy) => policy.key === key)!.id

        await rbacModule.createRbacRolePolicies([
          {
            role_id: promotionReader.id,
            policy_id: policyId("promotion:read"),
          },
          {
            role_id: customerReader.id,
            policy_id: policyId("promotion:read"),
          },
          {
            role_id: customerReader.id,
            policy_id: policyId("customer:read"),
          },
        ])

        await createAdminUser(dbConnection, promotionReaderHeaders, container, {
          email: "promotion-reader@medusa.js",
          roles: [promotionReader.id],
        })
        await createAdminUser(dbConnection, customerReaderHeaders, container, {
          email: "customer-reader@medusa.js",
          roles: [customerReader.id],
        })

        customer = (
          await api.post(
            "/admin/customers",
            { email: "jane@example.com" },
            adminHeaders
          )
        ).data.customer

        promotion = (
          await api.post(
            "/admin/promotions",
            {
              code: "CUSTOMER_ONLY",
              type: PromotionType.STANDARD,
              rules: [
                {
                  attribute: "customer.id",
                  operator: "in",
                  values: [customer.id],
                },
              ],
              application_method: {
                type: "percentage",
                target_type: "items",
                allocation: "across",
                value: 10,
              },
            },
            adminHeaders
          )
        ).data.promotion
      })

      it("forbids listing customers as rule values without customer:read", async () => {
        const error = await api
          .get(
            "/admin/promotions/rule-value-options/rules/customer",
            promotionReaderHeaders
          )
          .catch((e) => e)

        expect(error.response.status).toEqual(403)

        const regions = await api.get(
          "/admin/promotions/rule-value-options/rules/region",
          promotionReaderHeaders
        )

        expect(regions.status).toEqual(200)
      })

      it("lists customers as rule values with customer:read", async () => {
        const response = await api.get(
          "/admin/promotions/rule-value-options/rules/customer",
          customerReaderHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.values).toEqual([
          { label: "jane@example.com (no account)", value: customer.id },
        ])
      })

      it("only lists the customer attribute with customer:read", async () => {
        const getAttributeIds = async (headers) =>
          (
            await api.get(
              "/admin/promotions/rule-attribute-options/rules",
              headers
            )
          ).data.attributes.map((attribute) => attribute.id)

        const withoutCustomerRead = await getAttributeIds(
          promotionReaderHeaders
        )
        expect(withoutCustomerRead).not.toContain("customer")
        expect(withoutCustomerRead).toContain("customer_group")

        expect(await getAttributeIds(customerReaderHeaders)).toContain(
          "customer"
        )
      })

      it("only returns a promotion's customer rules with customer:read", async () => {
        const getCustomerRule = async (headers) =>
          (
            await api.get(`/admin/promotions/${promotion.id}/rules`, headers)
          ).data.rules.find((rule) => rule.attribute === "customer.id")

        expect(await getCustomerRule(promotionReaderHeaders)).toBeUndefined()
        expect((await getCustomerRule(customerReaderHeaders)).values).toEqual([
          { label: "jane@example.com (no account)", value: customer.id },
        ])
      })
    })
  },
})
