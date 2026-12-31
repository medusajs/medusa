// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminOrder } from "@medusajs/types"

import { OrderAllocateItemsForm } from "./order-allocate-items-form"

const mocks = vi.hoisted(() => ({
  allocateItems: vi.fn(() => Promise.resolve()),
}))

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("../../../../../hooks/api/reservations", () => ({
  useCreateReservationItem: () => ({
    mutateAsync: mocks.allocateItems,
    isPending: false,
  }),
}))

vi.mock("../../../../../hooks/api/orders", () => ({
  ordersQueryKeys: { details: () => ["orders"] },
}))

vi.mock("../../../../../hooks/api/stock-locations", () => ({
  useStockLocations: () => ({ stock_locations: [] }),
}))

vi.mock("../../../../../hooks/use-document-direction", () => ({
  useDocumentDirection: () => "ltr",
}))

vi.mock("../../../../../lib/query-client", () => ({
  queryClient: { invalidateQueries: vi.fn() },
}))

vi.mock("../../../../../components/common/thumbnail", () => ({
  Thumbnail: () => null,
}))

vi.mock("../../../../../components/modals", async () => {
  const { FormProvider } = await import("react-hook-form")
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )
  return {
    RouteFocusModal: {
      Form: ({ form, children }: any) => (
        <FormProvider {...form}>{children}</FormProvider>
      ),
      Header: Passthrough,
      Body: Passthrough,
      Footer: Passthrough,
      Close: Passthrough,
    },
    useRouteModal: () => ({ handleSuccess: vi.fn() }),
  }
})

vi.mock("@medusajs/ui", async (importOriginal) => {
  const Passthrough = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  )
  return {
    ...(await importOriginal<object>()),
    Select: Object.assign(
      ({ onValueChange }: { onValueChange: (value: string) => void }) => (
        <button type="button" onClick={() => onValueChange("sloc_1")}>
          select location
        </button>
      ),
      {
        Trigger: Passthrough,
        Value: Passthrough,
        Content: Passthrough,
        Item: Passthrough,
      }
    ),
  }
})

const buildItem = (
  id: string,
  stock: { available: number; required?: number }[]
) => ({
  id: `item_${id}`,
  title: id,
  product_title: id,
  variant_title: id,
  quantity: 10,
  detail: { fulfilled_quantity: 0 },
  variant: {
    manage_inventory: true,
    inventory_items: stock.map(({ required = 1 }) => ({
      required_quantity: required,
    })),
    inventory: stock.map(({ available }, i) => ({
      id: `iitem_${id}${i}`,
      title: `${id}${i}`,
      location_levels: [
        {
          location_id: "sloc_1",
          available_quantity: available,
          stocked_quantity: available,
        },
      ],
    })),
  },
})

const setup = (...items: ReturnType<typeof buildItem>[]) => {
  const { container } = render(
    <OrderAllocateItemsForm
      order={{ id: "order_1", items } as unknown as AdminOrder}
    />
  )
  fireEvent.click(screen.getByText("select location"))

  return {
    form: container.querySelector("form")!,
    setQuantity: (name: string, value: string) =>
      fireEvent.change(
        container.querySelector(`input[name="quantity.${name}"]`)!,
        { target: { value } }
      ),
    submit: () =>
      screen.getByRole<HTMLButtonElement>("button", {
        name: "orders.allocateItems.action",
      }),
  }
}

describe("OrderAllocateItemsForm", () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it("should allocate valid quantities", async () => {
    const { form, setQuantity, submit } = setup(
      buildItem("a", [{ available: 3 }])
    )

    setQuantity("item_a-iitem_a0", "3")
    expect(submit().disabled).toBe(false)

    fireEvent.submit(form)
    await waitFor(() => expect(mocks.allocateItems).toHaveBeenCalledTimes(1))
  })

  it("should stay invalid when another item is edited", async () => {
    const { form, setQuantity, submit } = setup(
      buildItem("a", [{ available: 3 }]),
      buildItem("b", [{ available: 3 }])
    )

    setQuantity("item_a-iitem_a0", "4")
    setQuantity("item_b-iitem_b0", "1")
    expect(submit().disabled).toBe(true)

    fireEvent.submit(form)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mocks.allocateItems).not.toHaveBeenCalled()

    setQuantity("item_a-iitem_a0", "3")
    expect(submit().disabled).toBe(false)
  })

  it("should stay invalid when the invalid item is hidden by the search", () => {
    const { setQuantity, submit } = setup(
      buildItem("a", [{ available: 3 }]),
      buildItem("b", [{ available: 3 }])
    )

    setQuantity("item_a-iitem_a0", "4")
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "b" } })
    setQuantity("item_b-iitem_b0", "1")

    expect(submit().disabled).toBe(true)
  })

  it("should validate every inventory item of a kit", () => {
    const { setQuantity, submit } = setup(
      buildItem("a", [{ available: 9 }, { available: 3, required: 2 }]),
      buildItem("b", [{ available: 3 }])
    )

    setQuantity("item_a-", "2")
    setQuantity("item_b-iitem_b0", "1")
    expect(submit().disabled).toBe(true)

    setQuantity("item_a-", "1")
    expect(submit().disabled).toBe(false)
  })

  it("should display and validate zero stock", () => {
    const { setQuantity, submit } = setup(buildItem("a", [{ available: 0 }]))

    expect(screen.getAllByText("0")).toHaveLength(2)

    setQuantity("item_a-iitem_a0", "1")
    expect(submit().disabled).toBe(true)
  })
})
