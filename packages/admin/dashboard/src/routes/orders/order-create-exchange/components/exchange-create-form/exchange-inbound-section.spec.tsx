// @vitest-environment jsdom
import React from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { useForm } from "react-hook-form"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HttpTypes } from "@medusajs/types"

import { ExchangeInboundSection } from "./exchange-inbound-section"
import { CreateExchangeSchemaType } from "./schema"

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

vi.mock("../../../../../hooks/api", () => ({
  useStockLocations: () => ({ stock_locations: [] }),
  useShippingOptions: mocks.useShippingOptions,
}))

vi.mock("../../../../../hooks/api/exchanges", () => {
  const mutation = () => ({ mutateAsync: vi.fn() })
  return {
    useAddExchangeInboundItems: mutation,
    useAddExchangeInboundShipping: mutation,
    useDeleteExchangeInboundShipping: mutation,
    useRemoveExchangeInboundItem: mutation,
    useUpdateExchangeInboundItem: mutation,
  }
})

vi.mock("../../../../../hooks/api/returns", () => ({
  useUpdateReturn: () => ({ mutateAsync: vi.fn() }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  useCanFilterShippingOptionsByLocation: mocks.canFilterByLocation,
}))

vi.mock("../../../../../components/modals", () => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )
  const Hidden = () => null
  return {
    RouteFocusModal: { Close: Passthrough },
    StackedFocusModal: Object.assign(Hidden, {
      Trigger: Hidden,
      Content: Hidden,
      Header: Hidden,
      Footer: Hidden,
    }),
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
      Field: () => null,
    },
  }
})

vi.mock("./exchange-inbound-item", () => ({
  ExchangeInboundItem: () => null,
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

const exchange = { id: "exchange_1" } as unknown as HttpTypes.AdminExchange

const preview = {
  items: [
    {
      id: "item_1",
      variant_id: "variant_1",
      detail: { return_requested_quantity: 1 },
      actions: [
        { id: "act_1", action: "RETURN_ITEM", exchange_id: "exchange_1" },
      ],
    },
  ],
  shipping_methods: [],
  order_change: { return_id: "ret_1" },
} as unknown as HttpTypes.AdminOrderPreview

const orderReturn = {
  id: "ret_1",
  location_id: LOCATION_ID,
} as unknown as HttpTypes.AdminReturn

const Harness = () => {
  const form = useForm<CreateExchangeSchemaType>({
    defaultValues: {
      inbound_items: [],
      outbound_items: [],
      location_id: LOCATION_ID,
    } as unknown as CreateExchangeSchemaType,
  })

  return (
    <ExchangeInboundSection
      order={order}
      preview={preview}
      exchange={exchange}
      orderReturn={orderReturn}
      form={form}
    />
  )
}

describe("ExchangeInboundSection inventory level warning", () => {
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
    render(<Harness />)

    await waitFor(() => {
      expect(mocks.listVariants).toHaveBeenCalledWith(
        expect.objectContaining({ id: ["variant_1"] })
      )
    })

    for (const [query] of mocks.listVariants.mock.calls) {
      expect(query.id?.length).toBeGreaterThan(0)
    }

    // The warning shows until the looked-up levels are rendered
    await waitFor(() => {
      expect(screen.queryByText("orders.returns.noInventoryLevel")).toBeNull()
    })
  })

  it.each([true, false])(
    "should only offer return shipping when options can be filtered by location (%s)",
    async (canFilterByLocation) => {
      mocks.canFilterByLocation.mockReturnValue(canFilterByLocation)

      render(<Harness />)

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
