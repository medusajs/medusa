// @vitest-environment jsdom
import React from "react"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AdminOrder, AdminOrderPreview, AdminReturn } from "@medusajs/types"

import { ReturnCreateForm } from "./return-create-form"

const { mocks, Passthrough } = vi.hoisted(() => ({
  mocks: {
    onClose: undefined as undefined | ((isSubmitSuccessful: boolean) => void),
    cancelReturnRequest: vi.fn(() => Promise.resolve({})),
  },
  Passthrough: ({ children }: { children?: React.ReactNode }) => children,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock("@medusajs/icons", () => ({
  PencilSquare: () => null,
}))

vi.mock("@medusajs/ui", () => ({
  Alert: Passthrough,
  Button: ({ children }: { children?: React.ReactNode }) => (
    <button type="button">{children}</button>
  ),
  CurrencyInput: () => null,
  Heading: Passthrough,
  IconButton: Passthrough,
  Switch: () => null,
  Text: Passthrough,
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
  usePrompt: () => vi.fn(),
}))

vi.mock("../../../../../components/modals", () => ({
  RouteFocusModal: {
    Form: ({
      children,
      onClose,
    }: {
      children: React.ReactNode
      onClose?: (isSubmitSuccessful: boolean) => void
    }) => {
      mocks.onClose = onClose
      return <>{children}</>
    },
    Header: Passthrough,
    Body: Passthrough,
    Footer: Passthrough,
    Close: Passthrough,
  },
  StackedFocusModal: Object.assign(Passthrough, {
    Trigger: Passthrough,
    Content: Passthrough,
    Header: Passthrough,
    Footer: Passthrough,
  }),
  useRouteModal: () => ({ handleSuccess: vi.fn() }),
  useStackedModal: () => ({ setIsOpen: vi.fn() }),
}))

vi.mock("../../../../../components/common/form", () => ({
  Form: {
    Field: () => null,
  },
}))

vi.mock("../../../../../components/inputs/combobox", () => ({
  Combobox: () => null,
}))

vi.mock("../../../../../components/utilities/keybound-form", () => ({
  KeyboundForm: ({ children }: { children: React.ReactNode }) => (
    <form>{children}</form>
  ),
}))

vi.mock("../../../../../hooks/api/returns", () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false })

  return {
    useAddReturnItem: mutation,
    useAddReturnShipping: mutation,
    useCancelReturnRequest: () => ({
      mutateAsync: mocks.cancelReturnRequest,
      isPending: false,
    }),
    useConfirmReturnRequest: mutation,
    useDeleteReturnShipping: mutation,
    useRemoveReturnItem: mutation,
    useUpdateReturn: mutation,
    useUpdateReturnItem: mutation,
    useUpdateReturnShipping: mutation,
  }
})

vi.mock("../../../../../hooks/api/shipping-options", () => ({
  useShippingOptions: () => ({ shipping_options: [] }),
}))

vi.mock("../../../../../hooks/api/stock-locations", () => ({
  useStockLocations: () => ({ stock_locations: [] }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => ({
  useOrderPermissions: () => ({ canUpdate: true }),
}))

vi.mock("../../../../../lib/client", () => ({
  sdk: { admin: { product: { retrieveVariant: vi.fn() } } },
}))

vi.mock("../../../common/placeholders", () => ({
  ReturnShippingPlaceholder: () => null,
}))

vi.mock("../add-return-items-table", () => ({
  AddReturnItemsTable: () => null,
}))

vi.mock("./return-item", () => ({
  ReturnItem: () => null,
}))

const order = {
  id: "order_1",
  items: [],
  currency_code: "usd",
} as unknown as AdminOrder

const activeReturn = {
  id: "return_1",
  location_id: null,
} as unknown as AdminReturn

const preview = {
  id: "order_1",
  items: [],
  shipping_methods: [],
  summary: { pending_difference: 0 },
  return_requested_total: 0,
} as unknown as AdminOrderPreview

const renderForm = () =>
  render(
    <ReturnCreateForm
      order={order}
      activeReturn={activeReturn}
      preview={preview}
    />
  )

describe("ReturnCreateForm", () => {
  afterEach(() => {
    cleanup()
    mocks.onClose = undefined
    mocks.cancelReturnRequest.mockClear()
  })

  it("should cancel the return request only once the form has closed", () => {
    const { unmount } = renderForm()

    act(() => {
      mocks.onClose!(false)
    })

    expect(mocks.cancelReturnRequest).not.toHaveBeenCalled()

    unmount()

    expect(mocks.cancelReturnRequest).toHaveBeenCalledTimes(1)
  })

  it("should not cancel the return request when the form closes after a successful submit", () => {
    const { unmount } = renderForm()

    act(() => {
      mocks.onClose!(true)
    })

    unmount()

    expect(mocks.cancelReturnRequest).not.toHaveBeenCalled()
  })
})
