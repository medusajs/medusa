import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { IStoreModuleService } from "@medusajs/types"
import { Modules } from "@medusajs/utils"
import qs from "qs"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"
import { createAuthenticatedCustomer } from "../../../../modules/helpers/create-authenticated-customer"

jest.setTimeout(30000)

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, api, getContainer, dbUtils }) => {
    let store
    let appContainer
    let productCategory1
    let productCategory2
    let storeHeaders
    let publishableKey
    let storeHeadersWithCustomer
    let customer
    let retailChannel
    let wholesaleChannel

    const createCategory = async (data, productIds) => {
      const response = await api.post(
        "/admin/product-categories",
        data,
        adminHeaders
      )

      await api.post(
        `/admin/product-categories/${response.data.product_category.id}/products`,
        { add: productIds },
        adminHeaders
      )

      const response2 = await api.get(
        `/admin/product-categories/${response.data.product_category.id}?fields=*products`,
        adminHeaders
      )

      return response2.data.product_category
    }

    beforeAll(async () => {
      appContainer = getContainer()
      publishableKey = await generatePublishableKey(appContainer)
      storeHeaders = generateStoreHeaders({ publishableKey })
      await createAdminUser(dbConnection, adminHeaders, appContainer)

      retailChannel = (
        await api.post("/admin/sales-channels", { name: "retail" }, adminHeaders)
      ).data.sales_channel
      wholesaleChannel = (
        await api.post(
          "/admin/sales-channels",
          { name: "wholesale" },
          adminHeaders
        )
      ).data.sales_channel
      await api.post(
        `/admin/api-keys/${publishableKey.id}/sales-channels`,
        { add: [retailChannel.id] },
        adminHeaders
      )

      const result = await createAuthenticatedCustomer(api, storeHeaders, {
        first_name: "tony",
        last_name: "stark",
        email: "tony@stark-industries.com",
      })

      customer = result.customer
      storeHeadersWithCustomer = {
        headers: {
          ...storeHeaders.headers,
          authorization: `Bearer ${result.jwt}`,
        },
      }

      const storeModule: IStoreModuleService = appContainer.resolve(
        Modules.STORE
      )
      // A default store is created when the app is started, so we want to delete that one and create one specifically for our tests.
      const defaultId = (await api.get("/admin/stores", adminHeaders)).data
        .stores?.[0]?.id
      if (defaultId) {
        await storeModule.deleteStores(defaultId)
      }

      store = await storeModule.createStores({
        name: "New store",
        supported_currencies: [
          { currency_code: "usd", is_default: true },
          { currency_code: "dkk" },
        ],
      })

      await dbUtils.snapshot()
    })

    describe("Get product-categories based on publishable key", () => {
      beforeEach(async () => {
        productCategory1 = await createCategory(
          {
            name: "test",
            is_internal: false,
            is_active: true,
            external_id: "ext-id-1",
          },
          []
        )

        productCategory2 = await createCategory(
          {
            name: "test2",
            is_internal: false,
            is_active: true,
            handle: "test-2",
            external_id: "ext-id-2",
          },
          []
        )
      })

      it("returns the external_id on id lookups", async () => {
        const response = await api.get(
          `/store/product-categories/${productCategory1.id}`,
          storeHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.product_category).toEqual(
          expect.objectContaining({
            id: productCategory1.id,
            external_id: "ext-id-1",
          })
        )
      })

      it("it filters on the external_id field", async () => {
        const searchParam = qs.stringify({
          external_id: "ext-id-2",
        })

        const response = await api.get(
          `/store/product-categories?${searchParam}`,
          storeHeaders
        )

        expect(response.status).toBe(200)
        expect(response.data.product_categories).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: productCategory2.id,
              external_id: "ext-id-2",
            }),
          ])
        )
      })
    })

    describe("GET /store/product-categories/:id", () => {
      it("returns 404 when the category does not exist", async () => {
        const response = await api
          .get(`/store/product-categories/pcat_doesnotexist`, storeHeaders)
          .catch((e) => e.response)

        expect(response.status).toEqual(404)
        expect(response.data.message).toEqual(
          "Product category with id: pcat_doesnotexist was not found"
        )
      })

      it.each([
        ["inactive", { is_active: false, is_internal: false }],
        ["internal", { is_active: true, is_internal: true }],
      ])("returns 404 for an %s category", async (_, flags) => {
        const category = await createCategory({ name: "hidden", ...flags }, [])

        const response = await api
          .get(`/store/product-categories/${category.id}`, storeHeaders)
          .catch((e) => e.response)

        expect(response.status).toEqual(404)
        expect(response.data.message).toEqual(
          `Product category with id: ${category.id} was not found`
        )
      })
    })

    describe("internal and inactive nested categories", () => {
      let parent
      let publicChild
      let internalChild
      let inactiveChild
      let internalParent
      let childOfInternal

      beforeEach(async () => {
        parent = await createCategory(
          { name: "parent", is_internal: false, is_active: true },
          []
        )
        publicChild = await createCategory(
          {
            name: "public child",
            is_internal: false,
            is_active: true,
            parent_category_id: parent.id,
          },
          []
        )
        internalChild = await createCategory(
          {
            name: "internal child",
            is_internal: true,
            is_active: true,
            parent_category_id: parent.id,
          },
          []
        )
        inactiveChild = await createCategory(
          {
            name: "inactive child",
            is_internal: false,
            is_active: false,
            parent_category_id: parent.id,
          },
          []
        )
        internalParent = await createCategory(
          { name: "internal parent", is_internal: true, is_active: true },
          []
        )
        childOfInternal = await createCategory(
          {
            name: "child of internal",
            is_internal: false,
            is_active: true,
            parent_category_id: internalParent.id,
          },
          []
        )
      })

      const childIdsOf = (category) =>
        (category?.category_children ?? []).map((child) => child.id)

      it("does not return hidden children when listing categories", async () => {
        const response = await api.get(
          "/store/product-categories",
          storeHeaders
        )

        expect(response.status).toEqual(200)
        const listed = response.data.product_categories.find(
          (c) => c.id === parent.id
        )
        expect(childIdsOf(listed)).toEqual([publicChild.id])
      })

      it("does not return a hidden parent when listing categories", async () => {
        const response = await api.get(
          "/store/product-categories",
          storeHeaders
        )

        expect(response.status).toEqual(200)
        const listed = response.data.product_categories.find(
          (c) => c.id === childOfInternal.id
        )
        expect(listed.parent_category).toBeFalsy()
      })

      it("does not return hidden children when retrieving a category", async () => {
        const response = await api.get(
          `/store/product-categories/${parent.id}`,
          storeHeaders
        )

        expect(response.status).toEqual(200)
        expect(childIdsOf(response.data.product_category)).toEqual([
          publicChild.id,
        ])
      })

      it("does not return a hidden parent when retrieving a category", async () => {
        const response = await api.get(
          `/store/product-categories/${childOfInternal.id}`,
          storeHeaders
        )

        expect(response.status).toEqual(200)
        expect(response.data.product_category.parent_category).toBeFalsy()
      })
    })

    describe("published products", () => {
      const createProduct = async (
        title,
        status,
        channelId = retailChannel.id
      ) =>
        (
          await api.post(
            "/admin/products",
            {
              title,
              status,
              sales_channels: [{ id: channelId }],
              options: [{ title: "size", values: ["one"] }],
              variants: [
                {
                  title: "one",
                  options: { size: "one" },
                  prices: [{ currency_code: "usd", amount: 10 }],
                },
              ],
            },
            adminHeaders
          )
        ).data.product

      const titlesOf = (category) =>
        (category?.products ?? []).map((product) => product.title).sort()

      it("does not expand unpublished products on a category", async () => {
        const draft = await createProduct("draft product", "draft")
        const published = await createProduct("published product", "published")
        const wholesale = await createProduct(
          "wholesale product",
          "published",
          wholesaleChannel.id
        )
        const category = await createCategory(
          { name: "published-products", is_internal: false, is_active: true },
          [draft.id, published.id, wholesale.id]
        )

        const response = await api.get(
          `/store/product-categories/${category.id}?fields=id,products.title`,
          storeHeaders
        )

        expect(response.status).toEqual(200)
        expect(titlesOf(response.data.product_category)).toEqual([
          "published product",
        ])
      })

      it("does not expand unpublished products through category_children", async () => {
        const draft = await createProduct("draft product", "draft")
        const published = await createProduct("published product", "published")
        const wholesale = await createProduct(
          "wholesale product",
          "published",
          wholesaleChannel.id
        )
        const parent = await createCategory(
          { name: "parent", is_internal: false, is_active: true },
          []
        )
        const child = await createCategory(
          {
            name: "child",
            is_internal: false,
            is_active: true,
            parent_category_id: parent.id,
          },
          [draft.id, published.id, wholesale.id]
        )

        const response = await api.get(
          `/store/product-categories/${parent.id}?fields=id,category_children.id,category_children.products.title`,
          storeHeaders
        )

        expect(response.status).toEqual(200)
        const children = response.data.product_category.category_children
        expect(children.find((c) => c.id === child.id)).toBeDefined()
        expect(titlesOf(children.find((c) => c.id === child.id))).toEqual([
          "published product",
        ])
      })

      it("does not expand unpublished products when listing categories", async () => {
        const draft = await createProduct("draft product", "draft")
        const published = await createProduct("published product", "published")
        const wholesale = await createProduct(
          "wholesale product",
          "published",
          wholesaleChannel.id
        )
        const category = await createCategory(
          { name: "listed", is_internal: false, is_active: true },
          [draft.id, published.id, wholesale.id]
        )

        const response = await api.get(
          "/store/product-categories?fields=id,products.title",
          storeHeaders
        )

        const listed = response.data.product_categories.find(
          (c) => c.id === category.id
        )
        expect(titlesOf(listed)).toEqual(["published product"])
      })
    })
  },
})
