// @vitest-environment jsdom
import React from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { FormProvider } from "react-hook-form"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { AdminOrder } from "@medusajs/types"

import { OrderAllocateItemsForm } from "../order-allocate-items-form"

const mocks = vi.hoisted(() => ({
  allocateItems: vi.fn(),
  handleSuccess: vi.fn(),
  invalidateQueries: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/ui", () => {
  const Select = ({
    value,
    onValueChange,
    children,
  }: {
    value?: string
    onValueChange?: (val: string) => void
    children: React.ReactNode
  }) => (
    <select
      aria-label="location"
      value={value ?? ""}
      onChange={(e) => onValueChange?.(e.target.value)}
    >
      <option value="" />
      {children}
    </select>
  )

  const SelectTrigger = React.forwardRef<
    HTMLDivElement,
    { children?: React.ReactNode; className?: string }
  >(function SelectTrigger() {
    return null
  })
  const SelectValue = function SelectValue() {
    return null
  }
  const SelectContent = function SelectContent({
    children,
  }: {
    children: React.ReactNode
  }) {
    return <>{children}</>
  }
  const SelectItem = function SelectItem({
    value,
    children,
  }: {
    value: string
    children: React.ReactNode
  }) {
    return <option value={value}>{children}</option>
  }

  Select.Trigger = SelectTrigger
  Select.Value = SelectValue
  Select.Content = SelectContent
  Select.Item = SelectItem

  const Input = React.forwardRef<
    HTMLInputElement,
    React.InputHTMLAttributes<HTMLInputElement>
  >(function MockInput(props, ref) {
    return <input ref={ref} {...props} />
  })

  return {
    Alert: ({
      children,
    }: {
      children: React.ReactNode
      className?: string
      dismissible?: boolean
      variant?: string
    }) => <div role="alert">{children}</div>,
    Button: ({
      children,
      isLoading: _isLoading,
      ...props
    }: React.ComponentProps<"button"> & { isLoading?: boolean }) => (
      <button {...props}>{children}</button>
    ),
    Heading: ({ children }: { children: React.ReactNode }) => (
      <h1>{children}</h1>
    ),
    Hint: ({
      children,
      variant: _variant,
      ...props
    }: React.HTMLAttributes<HTMLSpanElement> & { variant?: string }) => (
      <span {...props}>{children}</span>
    ),
    Input,
    Label: ({
      children,
      size: _size,
      weight: _weight,
      ...props
    }: React.LabelHTMLAttributes<HTMLLabelElement> & {
      size?: string
      weight?: string
    }) => <label {...props}>{children}</label>,
    Select,
    Text: ({
      children,
      as: Component = "span",
      weight: _weight,
      size: _size,
      leading: _leading,
      ...props
    }: {
      children: React.ReactNode
      as?: "span" | "div"
      weight?: string
      size?: string
      leading?: string
      className?: string
    }) => <Component {...props}>{children}</Component>,
    Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    clx: (...classes: Array<string | false | null | undefined>) =>
      classes.filter(Boolean).join(" "),
    toast: {
      success: vi.fn(),
      error: mocks.toastError,
    },
  }
})

vi.mock("../../../../../../components/modals", () => {
  const Form = ({
    form,
    children,
  }: {
    form: React.ComponentProps<typeof FormProvider>
    children: React.ReactNode
  }) => <FormProvider {...form}>{children}</FormProvider>

  return {
    RouteFocusModal: {
      Form,
      Header: () => null,
      Body: ({
        children,
        className,
      }: {
        children: React.ReactNode
        className?: string
      }) => <div className={className}>{children}</div>,
      Footer: ({ children }: { children: React.ReactNode }) => (
        <div>{children}</div>
      ),
      Close: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    },
    useRouteModal: () => ({ handleSuccess: mocks.handleSuccess }),
  }
})

vi.mock("../../../../../../components/common/thumbnail", () => ({
  Thumbnail: () => null,
}))

vi.mock("../../../../../../hooks/api/reservations", () => ({
  useCreateReservationItem: () => ({
    mutateAsync: mocks.allocateItems,
    isPending: false,
  }),
}))

vi.mock("../../../../../../hooks/api/stock-locations", () => ({
  useStockLocations: () => ({
    stock_locations: [{ id: "loc_1", name: "Warehouse A" }],
  }),
}))

vi.mock("../../../../../../lib/query-client", () => ({
  queryClient: {
    invalidateQueries: mocks.invalidateQueries,
  },
}))

const buildOrder = (items: unknown[]): AdminOrder =>
  ({
    id: "order_1",
    items,
  }) as unknown as AdminOrder

const makeLineItem = ({
  id,
  productTitle,
  variantTitle,
  quantity,
  inventoryId,
  availableQuantity,
  stockedQuantity,
  omitLocationLevel = false,
}: {
  id: string
  productTitle: string
  variantTitle: string
  quantity: number
  inventoryId: string
  availableQuantity: number
  stockedQuantity: number
  omitLocationLevel?: boolean
}) => ({
  id,
  title: variantTitle,
  product_title: productTitle,
  variant_title: variantTitle,
  quantity,
  detail: {
    fulfilled_quantity: 0,
  },
  variant: {
    manage_inventory: true,
    inventory_items: [
      {
        inventory_item_id: inventoryId,
        required_quantity: 1,
      },
    ],
    inventory: [
      {
        id: inventoryId,
        title: `${productTitle} Inv`,
        location_levels: omitLocationLevel
          ? []
          : [
              {
                location_id: "loc_1",
                available_quantity: availableQuantity,
                stocked_quantity: stockedQuantity,
              },
            ],
      },
    ],
  },
})

const makeKitItem = ({
  id,
  productTitle,
  quantity,
  components,
}: {
  id: string
  productTitle: string
  quantity: number
  components: Array<{
    inventoryId: string
    title: string
    requiredQuantity: number
    availableQuantity: number
    stockedQuantity: number
  }>
}) => ({
  id,
  title: productTitle,
  product_title: productTitle,
  variant_title: productTitle,
  quantity,
  detail: {
    fulfilled_quantity: 0,
  },
  variant: {
    manage_inventory: true,
    inventory_items: components.map((c) => ({
      inventory_item_id: c.inventoryId,
      required_quantity: c.requiredQuantity,
    })),
    inventory: components.map((c) => ({
      id: c.inventoryId,
      title: c.title,
      location_levels: [
        {
          location_id: "loc_1",
          available_quantity: c.availableQuantity,
          stocked_quantity: c.stockedQuantity,
        },
      ],
    })),
  },
})

const selectLocation = () => {
  fireEvent.change(screen.getByLabelText("location"), {
    target: { value: "loc_1" },
  })
}

const getQuantityInput = (container: HTMLElement, name: string) => {
  const input = container.querySelector(
    `input[name="quantity.${name}"]`
  ) as HTMLInputElement | null

  if (!input) {
    throw new Error(`Input for quantity.${name} not found`)
  }

  return input
}

describe("OrderAllocateItemsForm", () => {
  beforeEach(() => {
    mocks.allocateItems.mockReset()
    mocks.allocateItems.mockResolvedValue({})
    mocks.handleSuccess.mockReset()
    mocks.invalidateQueries.mockReset()
    mocks.invalidateQueries.mockResolvedValue(undefined)
    mocks.toastError.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it("keeps the submit button disabled when item A is over stock and item B is edited to a valid quantity", () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_a",
        productTitle: "Alpha Shirt",
        variantTitle: "Alpha",
        quantity: 5,
        inventoryId: "inv_a",
        availableQuantity: 3,
        stockedQuantity: 3,
      }),
      makeLineItem({
        id: "item_b",
        productTitle: "Beta Hat",
        variantTitle: "Beta",
        quantity: 5,
        inventoryId: "inv_b",
        availableQuantity: 5,
        stockedQuantity: 5,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    fireEvent.change(getQuantityInput(container, "item_a-inv_a"), {
      target: { value: "4" },
    })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.change(getQuantityInput(container, "item_b-inv_b"), {
      target: { value: "1" },
    })

    expect(submitButton.disabled).toBe(true)
  })

  it("blocks keyboard submission and shows an error when an over-stock item is hidden by search", async () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_a",
        productTitle: "Alpha Shirt",
        variantTitle: "Alpha",
        quantity: 5,
        inventoryId: "inv_a",
        availableQuantity: 3,
        stockedQuantity: 3,
      }),
      makeLineItem({
        id: "item_b",
        productTitle: "Beta Hat",
        variantTitle: "Beta",
        quantity: 5,
        inventoryId: "inv_b",
        availableQuantity: 5,
        stockedQuantity: 5,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    fireEvent.change(getQuantityInput(container, "item_a-inv_a"), {
      target: { value: "4" },
    })

    // Filter out item A so only item B is visible
    fireEvent.change(
      screen.getByPlaceholderText("orders.allocateItems.search"),
      {
        target: { value: "beta" },
      }
    )

    expect(screen.queryByText("Alpha Shirt")).toBeNull()

    const itemBInput = getQuantityInput(container, "item_b-inv_b")
    fireEvent.change(itemBInput, {
      target: { value: "1" },
    })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.keyDown(itemBInput, { key: "Enter", metaKey: true })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("blocks keyboard submission when an invalid quantity is entered", async () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_a",
        productTitle: "Alpha Shirt",
        variantTitle: "Alpha",
        quantity: 5,
        inventoryId: "inv_a",
        availableQuantity: 3,
        stockedQuantity: 3,
      }),
      makeLineItem({
        id: "item_b",
        productTitle: "Beta Hat",
        variantTitle: "Beta",
        quantity: 5,
        inventoryId: "inv_b",
        availableQuantity: 5,
        stockedQuantity: 5,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    const inputA = getQuantityInput(container, "item_a-inv_a")
    fireEvent.change(inputA, { target: { value: "4" } })
    fireEvent.change(getQuantityInput(container, "item_b-inv_b"), {
      target: { value: "1" },
    })

    fireEvent.keyDown(inputA, { key: "Enter", ctrlKey: true })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("displays 0 instead of '-' for zero stock and rejects positive quantities", async () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_zero",
        productTitle: "Zero Stock Tee",
        variantTitle: "Zero",
        quantity: 2,
        inventoryId: "inv_zero",
        availableQuantity: 0,
        stockedQuantity: 0,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    const availableTexts = screen.getAllByText("0")
    expect(availableTexts.length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText("-")).toBeNull()
    expect(screen.queryByText("00")).toBeNull()

    const input = getQuantityInput(container, "item_zero-inv_zero")
    fireEvent.change(input, { target: { value: "1" } })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.keyDown(input, { key: "Enter", metaKey: true })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("displays 0 for kit components with zero stock and blocks over-allocation on kit components", async () => {
    const order = buildOrder([
      makeKitItem({
        id: "kit_1",
        productTitle: "Gift Box",
        quantity: 2,
        components: [
          {
            inventoryId: "comp_zero",
            title: "Ribbon",
            requiredQuantity: 1,
            availableQuantity: 0,
            stockedQuantity: 0,
          },
          {
            inventoryId: "comp_ok",
            title: "Box",
            requiredQuantity: 1,
            availableQuantity: 10,
            stockedQuantity: 10,
          },
        ],
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    fireEvent.click(screen.getByText("orders.allocateItems.consistsOf"))

    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(2)

    fireEvent.change(getQuantityInput(container, "kit_1-comp_zero"), {
      target: { value: "1" },
    })
    fireEvent.change(getQuantityInput(container, "kit_1-comp_ok"), {
      target: { value: "1" },
    })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.keyDown(getQuantityInput(container, "kit_1-comp_ok"), {
      key: "Enter",
      metaKey: true,
    })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("treats a missing location level as 0 available and blocks positive quantities", async () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_missing",
        productTitle: "Unstocked Item",
        variantTitle: "Default",
        quantity: 2,
        inventoryId: "inv_missing",
        availableQuantity: 0,
        stockedQuantity: 0,
        omitLocationLevel: true,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    const input = getQuantityInput(container, "item_missing-inv_missing")
    fireEvent.change(input, { target: { value: "1" } })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.keyDown(input, { key: "Enter", metaKey: true })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("propagates kit root changes to components and blocks submission when a component exceeds stock", async () => {
    const order = buildOrder([
      makeKitItem({
        id: "kit_1",
        productTitle: "Gift Box",
        quantity: 3,
        components: [
          {
            inventoryId: "comp_1",
            title: "Ribbon",
            requiredQuantity: 2,
            availableQuantity: 3,
            stockedQuantity: 3,
          },
          {
            inventoryId: "comp_2",
            title: "Box",
            requiredQuantity: 1,
            availableQuantity: 10,
            stockedQuantity: 10,
          },
        ],
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    const rootInput = getQuantityInput(container, "kit_1-")
    fireEvent.change(rootInput, { target: { value: "2" } })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.click(screen.getByText("orders.allocateItems.consistsOf"))
    expect(container.querySelectorAll("svg.text-ui-fg-error").length).toBe(1)

    fireEvent.keyDown(rootInput, { key: "Enter", metaKey: true })

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "orders.allocateItems.error.quantityExceedsAvailable"
      )
    })

    expect(mocks.allocateItems).not.toHaveBeenCalled()
  })

  it("submits reservation items when all quantities are within available stock", async () => {
    const order = buildOrder([
      makeLineItem({
        id: "item_a",
        productTitle: "Alpha Shirt",
        variantTitle: "Alpha",
        quantity: 5,
        inventoryId: "inv_a",
        availableQuantity: 3,
        stockedQuantity: 3,
      }),
      makeLineItem({
        id: "item_b",
        productTitle: "Beta Hat",
        variantTitle: "Beta",
        quantity: 5,
        inventoryId: "inv_b",
        availableQuantity: 5,
        stockedQuantity: 5,
      }),
    ])

    const { container } = render(<OrderAllocateItemsForm order={order} />)
    selectLocation()

    fireEvent.change(getQuantityInput(container, "item_a-inv_a"), {
      target: { value: "2" },
    })
    fireEvent.change(getQuantityInput(container, "item_b-inv_b"), {
      target: { value: "3" },
    })

    const submitButton = screen.getByRole("button", {
      name: "orders.allocateItems.action",
    }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(false)

    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(mocks.allocateItems).toHaveBeenCalledTimes(2)
    })

    expect(mocks.allocateItems).toHaveBeenCalledWith({
      location_id: "loc_1",
      inventory_item_id: "inv_a",
      line_item_id: "item_a",
      quantity: 2,
    })
    expect(mocks.allocateItems).toHaveBeenCalledWith({
      location_id: "loc_1",
      inventory_item_id: "inv_b",
      line_item_id: "item_b",
      quantity: 3,
    })
  })
})
