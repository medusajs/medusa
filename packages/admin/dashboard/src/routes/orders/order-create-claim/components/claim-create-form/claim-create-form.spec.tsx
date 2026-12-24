// @vitest-environment jsdom
import React from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { ClaimCreateForm } from "./claim-create-form"

const mocks = vi.hoisted(() => ({
  listVariants: vi.fn(),
  useShippingOptions: vi.fn(() => ({ shipping_options: [] })),
  canFilterByLocation: vi.fn(() => true),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("../../../../../lib/client", () => ({
  sdk: { admin: { productVariant: { list: mocks.listVariants } } },
}))

vi.mock("../../../../../hooks/api/stock-locations", () => ({
  useStockLocations: () => ({ stock_locations: [] }),
}))

vi.mock("../../../../../hooks/api/shipping-options", () => ({
  useShippingOptions: mocks.useShippingOptions,
}))

vi.mock("../../../../../hooks/api/claims", () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false })
  return {
    useAddClaimInboundItems: mutation,
    useAddClaimInboundShipping: mutation,
    useCancelClaimRequest: mutation,
    useClaimConfirmRequest: mutation,
    useDeleteClaimInboundShipping: mutation,
    useRemoveClaimInboundItem: mutation,
    useUpdateClaimInboundItem: mutation,
    useUpdateClaimInboundShipping: mutation,
    useUpdateClaimOutboundShipping: mutation,
  }
})

vi.mock("../../../../../hooks/api/orders", () => ({
  useUpdateOrderChange: () => ({ mutateAsync: vi.fn() }),
}))

vi.mock("../../../../../hooks/api/returns", () => ({
  useUpdateReturn: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  useOrderPermissions: () => ({ canUpdate: true }),
  useCanFilterShippingOptionsByLocation: mocks.canFilterByLocation,
}))

vi.mock("../../../../../components/modals", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )
  const Hidden = () => null
  return {
    RouteFocusModal: {
      Form: Passthrough,
      Header: Hidden,
      Body: Passthrough,
      Footer: Hidden,
      Close: Passthrough,
    },
    StackedFocusModal: Object.assign(Hidden, {
      Trigger: Hidden,
      Content: Hidden,
      Header: Hidden,
      Footer: Hidden,
    }),
    useRouteModal: () => ({ handleSuccess: vi.fn() }),
    useStackedModal: () => ({ setIsOpen: vi.fn() }),
  }
})

vi.mock("../../../../../components/common/form", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )
  return {
    Form: {
      Label: Passthrough,
      Hint: Passthrough,
      Item: Passthrough,
      Control: Passthrough,
      ErrorMessage: () => null,
      Field: () => null,
    },
  }
})

vi.mock(
  "../../../../../components/utilities/keybound-form/keybound-form.tsx",
  () => ({
    KeyboundForm: ({ children }: { children?: React.ReactNode }) => (
      <form>{children}</form>
    ),
  })
)

vi.mock("./claim-inbound-item.tsx", () => ({
  ClaimInboundItem: () => null,
}))

vi.mock("./claim-outbound-section", () => ({
  ClaimOutboundSection: () => null,
}))

const LOCATION_ID = "sloc_1"

const order = {
  id: "order_1",
  currency_code: "usd",
  items: [
    {
      id: "item_1",
      variant_id: "variant_1",
      variant: { id: "variant_1", manage_inventory: true },
    },
  ],
} as unknown as HttpTypes.AdminOrder

const claim = { id: "claim_1" } as unknown as HttpTypes.AdminClaim

const buildPreview = (items: unknown[]) =>
  ({
    items,
    shipping_methods: [],
    summary: { pending_difference: 0 },
    order_change: { id: "ordch_1", return_id: "ret_1" },
  }) as unknown as HttpTypes.AdminOrderPreview

const previewItem = {
  id: "item_1",
  variant_id: "variant_1",
  total: 0,
  detail: { return_requested_quantity: 1 },
  actions: [{ id: "act_1", action: "RETURN_ITEM", claim_id: "claim_1" }],
}

const orderReturn = {
  id: "ret_1",
  location_id: LOCATION_ID,
} as unknown as HttpTypes.AdminReturn

describe("ClaimCreateForm inventory level warning", () => {
  beforeEach(() => {
    mocks.listVariants.mockImplementation(async ({ id }: { id?: string[] }) => {
      if (!id?.length) {
        return {
          variants: [
            {
              id: "variant_other",
              inventory: [{ location_levels: [] }],
            },
          ],
        }
      }

      return {
        variants: id.map((variantId) => ({
          id: variantId,
          inventory: [{ location_levels: [{ location_id: LOCATION_ID }] }],
        })),
      }
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it("should look up the variants of inbound items added while the form is open by the order's lines", async () => {
    const { rerender } = render(
      <ClaimCreateForm
        order={order}
        claim={claim}
        preview={buildPreview([])}
        orderReturn={orderReturn}
      />
    )

    await new Promise((resolve) => setTimeout(resolve, 0))

    rerender(
      <ClaimCreateForm
        order={order}
        claim={claim}
        preview={buildPreview([previewItem])}
        orderReturn={orderReturn}
      />
    )

    await waitFor(() => {
      expect(mocks.listVariants).toHaveBeenCalledWith(
        expect.objectContaining({ id: ["variant_1"] })
      )
    })

    for (const [query] of mocks.listVariants.mock.calls) {
      expect(query.id?.length).toBeGreaterThan(0)
    }

    expect(screen.queryByText("orders.returns.noInventoryLevel")).toBeNull()
  })

  it.each([true, false])(
    "should only offer return shipping when options can be filtered by location (%s)",
    async (canFilterByLocation) => {
      mocks.canFilterByLocation.mockReturnValue(canFilterByLocation)

      render(
        <ClaimCreateForm
          order={order}
          claim={claim}
          preview={buildPreview([previewItem])}
          orderReturn={orderReturn}
        />
      )

      await waitFor(() => {
        expect(mocks.useShippingOptions).toHaveBeenLastCalledWith(
          expect.objectContaining({ stock_location_id: LOCATION_ID }),
          { enabled: canFilterByLocation }
        )
      })

      await screen.findByText(/orders.returns.locationHint/)

      expect(!!screen.queryByText(/orders.returns.inboundShippingHint/)).toBe(
        canFilterByLocation
      )
    }
  )
})
