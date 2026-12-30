import { Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  adminHeaders,
  createAdminUser,
} from "../../../../helpers/create-admin-user"
import {
  getPricelistFixture,
  getProductFixture,
} from "../../../../helpers/fixtures"

jest.setTimeout(60 * 1000)

process.env.ENABLE_RBAC_MODULE = "true"

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer }) => {
    describe("Price list price writes with RBAC", () => {
      const priceListEditorHeaders = { headers: {} }
      const priceEditorHeaders = { headers: {} }
      let product
      let priceList
      let price

      beforeEach(async () => {
        const container = getContainer()
        await createAdminUser(dbConnection, adminHeaders, container)

        const rbacModule = container.resolve(Modules.RBAC)
        const [priceListEditor, priceEditor] = await rbacModule.createRbacRoles(
          [{ name: "Price List Editor" }, { name: "Price Editor" }]
        )

        const priceListKeys = [
          "price_list:read",
          "price_list:create",
          "price_list:update",
          "price:read",
          "product:read",
        ]
        const priceKeys = ["price:create", "price:update", "price:delete"]

        const policies = await rbacModule.listRbacPolicies({
          key: [...priceListKeys, ...priceKeys],
        })
        const policyId = (key: string) =>
          policies.find((policy) => policy.key === key)!.id

        await rbacModule.createRbacRolePolicies([
          ...priceListKeys.map((key) => ({
            role_id: priceListEditor.id,
            policy_id: policyId(key),
          })),
          ...[...priceListKeys, ...priceKeys].map((key) => ({
            role_id: priceEditor.id,
            policy_id: policyId(key),
          })),
        ])

        await createAdminUser(dbConnection, priceListEditorHeaders, container, {
          email: "price-list-editor@medusa.js",
          roles: [priceListEditor.id],
        })
        await createAdminUser(dbConnection, priceEditorHeaders, container, {
          email: "price-editor@medusa.js",
          roles: [priceEditor.id],
        })

        const shippingProfile = (
          await api.post(
            "/admin/shipping-profiles",
            { name: "Test", type: "default" },
            adminHeaders
          )
        ).data.shipping_profile

        product = (
          await api.post(
            "/admin/products",
            getProductFixture({
              title: "Test product",
              shipping_profile_id: shippingProfile.id,
            }),
            adminHeaders
          )
        ).data.product

        priceList = (
          await api.post(
            "/admin/price-lists",
            getPricelistFixture({
              title: "Sale",
              prices: [
                {
                  amount: 100,
                  currency_code: "usd",
                  variant_id: product.variants[0].id,
                },
              ],
            }),
            adminHeaders
          )
        ).data.price_list

        price = (
          await api.get(`/admin/price-lists/${priceList.id}/prices`, adminHeaders)
        ).data.prices[0]
      })

      const listPriceListPrices = async () =>
        (
          await api.get(`/admin/price-lists/${priceList.id}/prices`, adminHeaders)
        ).data.prices

      it("forbids creating, updating, and deleting prices in batch without the price policies", async () => {
        const batches = [
          {
            create: [
              {
                amount: 1,
                currency_code: "eur",
                variant_id: product.variants[0].id,
              },
            ],
          },
          {
            update: [
              {
                id: price.id,
                amount: 1,
                variant_id: product.variants[0].id,
              },
            ],
          },
          { delete: [price.id] },
        ]

        for (const batch of batches) {
          const error = await api
            .post(
              `/admin/price-lists/${priceList.id}/prices/batch`,
              batch,
              priceListEditorHeaders
            )
            .catch((e) => e)

          expect(error.response?.status).toEqual(403)
        }

        expect(await listPriceListPrices()).toEqual([
          expect.objectContaining({ id: price.id, amount: 100 }),
        ])
      })

      it("forbids removing a product's prices without price:delete", async () => {
        const error = await api
          .post(
            `/admin/price-lists/${priceList.id}/products`,
            { remove: [product.id] },
            priceListEditorHeaders
          )
          .catch((e) => e)

        expect(error.response?.status).toEqual(403)
        expect(await listPriceListPrices()).toHaveLength(1)
      })

      it("forbids creating a price list with prices without price:create", async () => {
        const payload = getPricelistFixture({
          title: "Another sale",
          prices: [
            {
              amount: 1,
              currency_code: "usd",
              variant_id: product.variants[0].id,
            },
          ],
        })

        const error = await api
          .post("/admin/price-lists", payload, priceListEditorHeaders)
          .catch((e) => e)

        expect(error.response?.status).toEqual(403)

        const response = await api.post(
          "/admin/price-lists",
          { ...payload, title: "Sale without prices", prices: [] },
          priceListEditorHeaders
        )

        expect(response.status).toEqual(200)
      })

      it("allows price list price writes with the price policies", async () => {
        const batch = await api.post(
          `/admin/price-lists/${priceList.id}/prices/batch`,
          {
            create: [
              {
                amount: 1,
                currency_code: "eur",
                variant_id: product.variants[0].id,
              },
            ],
            update: [
              {
                id: price.id,
                amount: 50,
                variant_id: product.variants[0].id,
              },
            ],
          },
          priceEditorHeaders
        )
        expect(batch.status).toEqual(200)

        const removed = await api.post(
          `/admin/price-lists/${priceList.id}/products`,
          { remove: [product.id] },
          priceEditorHeaders
        )
        expect(removed.status).toEqual(200)
        expect(await listPriceListPrices()).toHaveLength(0)
      })
    })
  },
})
