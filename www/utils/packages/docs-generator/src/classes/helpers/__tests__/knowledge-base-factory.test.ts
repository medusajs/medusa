import ts from "typescript"
import { describe, expect, it } from "vitest"
import { SUMMARY_PLACEHOLDER } from "../../../constants.js"
import KnowledgeBaseFactory from "../knowledge-base-factory.js"

const factory = new KnowledgeBaseFactory()
const PropertySignature = ts.SyntaxKind.PropertySignature

describe("tryToGetSummary", () => {
  it.each([
    [
      "FilterableProductProps",
      "The filters to apply on the retrieved products.",
    ],
    ["CreateProductDTO", "The product to be created."],
    ["CreateProductDTO[]", "The products to be created."],
    ["UpdateProductDTO", "The attributes to update in the product."],
    [
      "UpsertProductDTO[]",
      "The attributes in the products to be created or updated.",
    ],
    ["ProductVariantDTO", "The product variant details."],
    [
      "IProductModuleService",
      "The main service interface for the Product Module.",
    ],
    ["customHeaders", "Custom headers to attach to the request."],
  ])("retrieves the summary of %s", (str, expected) => {
    expect(factory.tryToGetSummary({ str })).toBe(expected)
  })

  it("uses the type argument of FindConfig", () => {
    expect(factory.tryToGetSummary({ str: "FindConfig<OrderDTO>" })).toContain(
      "how the order is retrieved"
    )
  })

  it("uses the parent name in the summary of IDs", () => {
    expect(
      factory.tryToGetSummary({
        str: "id",
        kind: PropertySignature,
        templateOptions: { rawParentName: "OrderDTO" },
      })
    ).toBe("The ID of the order.")
    expect(
      factory.tryToGetSummary({
        str: "id",
        kind: PropertySignature,
        templateOptions: {
          rawParentName: "FilterableOrderProps",
          parentName: "order",
        },
      })
    ).toBe("The IDs to filter the orders by.")
  })

  it("only matches the kinds of an item", () => {
    expect(
      factory.tryToGetSummary({ str: "cart_id", kind: PropertySignature })
    ).toBe("The ID of the associated cart.")
    expect(factory.tryToGetSummary({ str: "cart_id" })).toBe(undefined)
  })

  it("returns undefined for unknown names", () => {
    expect(factory.tryToGetSummary({ str: "unknown" })).toBe(undefined)
  })
})

describe("function templates", () => {
  const getSymbol = (name: string) =>
    ({ getName: () => name }) as unknown as ts.Symbol
  const plural = { pluralIndicatorStr: "DTO[]" }

  it.each([
    [
      "listAndCountProducts",
      "retrieves a paginated list of products along with the total count of available products satisfying the provided filters.",
    ],
    [
      "listProducts",
      "retrieves a paginated list of products based on optional filters and configuration.",
    ],
    ["retrieveProduct", "retrieves a product by its ID."],
    ["createProducts", "creates a product."],
    ["createOrders", "creates an order."],
    ["updateProducts", "updates an existing product."],
    ["deleteProducts", "deletes a product by its ID."],
    ["softDeleteProducts", "soft deletes a product by its ID."],
    ["restoreOrders", "restores a soft deleted order by its ID."],
    ["upsertProducts", "updates or creates a product if it doesn't exist."],
  ])("retrieves the singular summary of %s", (name, expected) => {
    expect(factory.tryToGetFunctionSummary({ symbol: getSymbol(name) })).toBe(
      expected
    )
  })

  it.each([
    ["createProducts", "creates products."],
    ["updateProducts", "updates existing products."],
    ["deleteProducts", "deletes products by their IDs."],
    ["softDeleteProducts", "soft deletes products by their IDs."],
    ["restoreProducts", "restores soft deleted products by their IDs."],
    ["upsertProducts", "updates or creates products if they don't exist."],
  ])("retrieves the plural summary of %s", (name, expected) => {
    expect(
      factory.tryToGetFunctionSummary({
        symbol: getSymbol(name),
        templateOptions: plural,
      })
    ).toBe(expected)
  })

  it.each([
    [
      "listAndCountProducts",
      "The list of products along with their total count.",
    ],
    ["listProducts", "The list of products."],
    ["createProducts", "The created products."],
    ["updateProducts", "The updated products."],
    ["upsertProducts", "The created or updated products."],
  ])("retrieves the returns of %s", (name, expected) => {
    expect(
      factory.tryToGetFunctionReturns({
        symbol: getSymbol(name),
        templateOptions: plural,
      })
    ).toBe(expected)
  })

  it("returns undefined for other functions", () => {
    const symbol = getSymbol("calculate")

    expect(factory.tryToGetFunctionSummary({ symbol })).toBe(undefined)
    expect(factory.tryToGetFunctionReturns({ symbol })).toBe(undefined)
  })
})

describe("tryToGetOasSchemaDescription", () => {
  it.each([
    ["$eq", undefined, "Filter by an exact match."],
    ["id", "Products", "The product's ID."],
    ["sales_channel", "Products", "The product's sales channel."],
    ["product", "Products", "The product's details."],
    ["title", undefined, undefined],
  ])("describes %s with the parent %s", (str, parentName, expected) => {
    expect(
      factory.tryToGetOasSchemaDescription({
        str,
        templateOptions: { parentName },
      })
    ).toBe(expected)
  })

  it("describes the properties of delete responses", () => {
    const templateOptions = {
      parentName: "products",
      rawParentName: "AdminProductDeleteResponse",
    }

    expect(
      factory.tryToGetOasSchemaDescription({ str: "object", templateOptions })
    ).toBe("The name of the deleted object.")
    expect(
      factory.tryToGetOasSchemaDescription({ str: "deleted", templateOptions })
    ).toBe("Whether the product was deleted.")
  })
})

describe("tryToGetOasMethodSummaryAndDescription", () => {
  it.each([
    ["get", "admin/products", "List Products"],
    ["post", "admin/products", "Create Product"],
    ["delete", "admin/products", "Delete Products"],
    ["get", "admin/products/[id]", "Get a Product"],
    ["post", "admin/products/[id]", "Update a Product"],
    ["delete", "admin/products/[id]", "Delete a Product"],
    ["get", "admin/products/[id]/variants", "List Variants"],
    ["post", "admin/products/[id]/variants", "Add Variant to Product"],
    [
      "delete",
      "admin/products/[id]/variants/[variant_id]",
      "Remove Variant from Product",
    ],
    ["post", "admin/products/[id]/variants/batch", "Add Variants to Product"],
    ["post", "admin/products/[id]/batch", "Add Products to Product"],
  ])("summarizes %s %s", (httpMethod, oasPath, expected) => {
    expect(
      factory.tryToGetOasMethodSummaryAndDescription({
        httpMethod,
        oasPath,
        tag: "Products",
      }).summary
    ).toBe(expected)
  })

  it("uses the lowercase names in the description", () => {
    expect(
      factory.tryToGetOasMethodSummaryAndDescription({
        httpMethod: "post",
        oasPath: "admin/products/[id]/variants",
        tag: "Products",
      }).description
    ).toBe("Add a variant to a product.")
  })

  it("doesn't use the placeholder for any method", () => {
    const { summary, description } =
      factory.tryToGetOasMethodSummaryAndDescription({
        httpMethod: "get",
        oasPath: "store/products",
        tag: "Products",
      })

    expect([summary, description]).not.toContain(SUMMARY_PLACEHOLDER)
  })
})

describe("tryToGetObjectPropertySummary", () => {
  const getSummary = (
    str: string,
    details: {
      isBoolean?: boolean
      isClassOrInterface?: boolean
      classOrInterfaceName?: string
    } = {},
    parentName = "order"
  ) =>
    factory.tryToGetObjectPropertySummary({
      retrieveOptions: {
        str,
        kind: PropertySignature,
        templateOptions: { parentName, rawParentName: "OrderDTO" },
      },
      propertyDetails: {
        isBoolean: false,
        isClassOrInterface: false,
        ...details,
      },
    })

  it.each([
    ["expires_at", "The date the order expires."],
    ["canceled_at", "The date the order was canceled."],
    [
      "marked_shipped_by",
      "The ID of the user that marked the order as shipped.",
    ],
    ["created_by", "The ID of the user that created the order."],
    ["rules_count", "The number of rules of the order."],
    ["variant_sku", "The SKU of the order's variant."],
    [
      "currency_code",
      "The ISO 3 currency code of the order. For example, `usd`.",
    ],
    ["metadata", "Holds custom data in key-value pairs."],
    ["max_quantity", "The maximum quantity of the order."],
  ])("summarizes %s", (str, expected) => {
    expect(getSummary(str)).toBe(expected)
  })

  it.each([
    ["is_giftcard", "Whether the order is a gift card."],
    ["is_default_shipping", "Whether the order is the default for shipping."],
    ["is_system_default", "Whether the order is the system default."],
    ["is_custom_price", "Whether the order has a custom price."],
    ["has_account", "Whether the order has an account."],
    ["has_items", "Whether the order has items."],
    ["discountable", "Whether the order is discountable."],
    ["requires_shipping", "Whether the order requires shipping."],
  ])("summarizes the boolean %s", (str, expected) => {
    expect(getSummary(str, { isBoolean: true })).toBe(expected)
  })

  it("doesn't refer to a relation of the same type as the parent", () => {
    expect(getSummary("product_title", {}, "product")).toBe(
      "The product title of the product."
    )
  })

  it("summarizes relations", () => {
    expect(
      getSummary("address", {
        isClassOrInterface: true,
        classOrInterfaceName: "order address",
      })
    ).toBe("The associated order address.")
  })
})
