import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "../../types"
import { applyCrossModuleFilter } from "../apply-cross-module-filter"

const mockGetNotAllowedFields = jest.fn()

jest.mock("@medusajs/modules-sdk", () => ({
  MedusaModule: { isInstalled: () => true },
}))

jest.mock("../policies/rbac-field-filter", () => ({
  RBACFieldFilter: jest.fn(() => ({
    getNotAllowedFields: mockGetNotAllowedFields,
  })),
}))

describe("applyCrossModuleFilter", () => {
  const run = async (filterableFields: Record<string, unknown>) => {
    const req = { filterableFields } as unknown as MedusaRequest
    const next: MedusaNextFunction = jest.fn()

    await applyCrossModuleFilter({
      filterableField: "sales_channel_id",
      relationPath: "product.sales_channels.id",
    })(req, {} as MedusaResponse, next)

    expect(next).toHaveBeenCalledWith()

    return req.filterableFields
  }

  it("moves the filter into the nested relation path", async () => {
    const filters = await run({ id: "variant_1", sales_channel_id: ["sc_1"] })

    expect(filters).toEqual({
      id: "variant_1",
      product: { sales_channels: { id: ["sc_1"] } },
    })
  })

  it("merges into existing relation filters", async () => {
    const filters = await run({
      product: { status: "published" },
      sales_channel_id: "sc_1",
    })

    expect(filters).toEqual({
      product: { status: "published", sales_channels: { id: "sc_1" } },
    })
  })

  it("leaves the filters untouched when the field is not set", async () => {
    const filters = await run({ id: "variant_1", sales_channel_id: [] })

    expect(filters).toEqual({ id: "variant_1", sales_channel_id: [] })
  })

  describe("with RBAC", () => {
    const runWithRbac = (filterableFields: Record<string, unknown>) => {
      const req = {
        filterableFields,
        queryConfig: { entity: "product_variant" },
        auth_context: { actor_id: "user_1", actor_type: "user" },
        rbac_context: {
          policies: [{ resource: "product_variant", operation: "read" }],
          permissions: ["product_variant:read"],
        },
      } as unknown as MedusaRequest
      const next: MedusaNextFunction = jest.fn()

      return applyCrossModuleFilter({
        filterableField: "sales_channel_id",
        relationPath: "product.sales_channels.id",
      })(req, {} as MedusaResponse, next)
    }

    beforeEach(() => {
      mockGetNotAllowedFields.mockReset()
    })

    it("rejects the filter when the actor cannot read the relation path", async () => {
      mockGetNotAllowedFields.mockResolvedValue(["product.sales_channels.id"])

      await expect(runWithRbac({ sales_channel_id: "sc_1" })).rejects.toThrow(
        "Filter field sales_channel_id is not valid"
      )
      expect(mockGetNotAllowedFields).toHaveBeenCalledWith({
        entity: "product_variant",
        parsedFields: {
          fields: new Set(["product.sales_channels.id"]),
          starFields: new Set(),
        },
      })
    })

    it("does not check the relation path when the filter is not set", async () => {
      await runWithRbac({ id: "variant_1" })

      expect(mockGetNotAllowedFields).not.toHaveBeenCalled()
    })
  })
})
