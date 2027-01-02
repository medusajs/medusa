// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { TooltipProvider } from "@medusajs/ui"
import { afterEach, describe, expect, it, vi } from "vitest"

import { ExtendedOrder } from "../../constants"
import { OrderTimeline } from "./order-timeline"

const mocks = vi.hoisted(() => ({
  returns: [] as unknown[],
  claims: [] as unknown[],
  exchanges: [] as unknown[],
  canUpdate: false,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count !== undefined ? `${key}:${options.count}` : key,
  }),
}))

vi.mock("../../../../../components/common/user-link", () => ({
  By: () => null,
}))

vi.mock("./activity-items", () => ({
  default: ({ title }: { title: string }) => <span>{title}</span>,
}))

vi.mock("../../../../../hooks/use-date", () => ({
  useDate: () => ({
    getFullDate: () => "",
    getRelativeDate: () => "",
  }),
}))

vi.mock("../../../../../hooks/api", () => ({
  useCancelOrderTransfer: () => ({ mutateAsync: vi.fn() }),
  useCustomer: () => ({}),
  useOrder: () => ({}),
  useOrderChanges: () => ({ order_changes: [] }),
  useOrderLineItems: () => ({ order_items: [] }),
}))

vi.mock("../../../../../hooks/api/returns", () => ({
  useCancelReturn: () => ({ mutateAsync: vi.fn() }),
  useReturns: () => ({ returns: mocks.returns }),
}))

vi.mock("../../../../../hooks/api/claims", () => ({
  useCancelClaim: () => ({ mutateAsync: vi.fn() }),
  useClaims: () => ({ claims: mocks.claims }),
}))

vi.mock("../../../../../hooks/api/exchanges", () => ({
  useCancelExchange: () => ({ mutateAsync: vi.fn() }),
  useExchanges: () => ({ exchanges: mocks.exchanges }),
}))

vi.mock("../../../../../hooks/use-resource-permissions", () => {
  const permissions = () => ({ canRead: true, canUpdate: mocks.canUpdate })
  return {
    useFulfillmentPermissions: permissions,
    useOrderChangePermissions: permissions,
    useOrderClaimPermissions: permissions,
    useOrderExchangePermissions: permissions,
    useOrderPermissions: permissions,
    usePaymentPermissions: () => ({ canRead: false }),
    useRefundPermissions: permissions,
    useReturnPermissions: permissions,
  }
})

const order = {
  id: "order_1",
  version: 1,
  items: [],
  fulfillments: [],
  payment_collections: [],
} as unknown as ExtendedOrder

const renderTimeline = () =>
  render(
    <TooltipProvider>
      <OrderTimeline order={order} />
    </TooltipProvider>
  )

describe("OrderTimeline", () => {
  afterEach(() => {
    mocks.returns = []
    mocks.claims = []
    mocks.exchanges = []
    mocks.canUpdate = false
    cleanup()
  })

  it("shows the cancel action for a claim that isn't canceled", () => {
    mocks.canUpdate = true
    mocks.claims = [
      {
        id: "claim_1",
        order_id: "order_1",
        created_at: "2024-01-01T00:00:00.000Z",
        canceled_at: null,
        additional_items: [],
      },
    ]

    renderTimeline()

    expect(screen.getByText("orders.activity.events.claim.created")).toBeTruthy()
    expect(screen.getByText("actions.cancel")).toBeTruthy()
  })

  it("hides the cancel action for a canceled claim", () => {
    mocks.canUpdate = true
    mocks.claims = [
      {
        id: "claim_1",
        order_id: "order_1",
        created_at: "2024-01-01T00:00:00.000Z",
        canceled_at: "2024-01-02T00:00:00.000Z",
        additional_items: [],
      },
    ]

    renderTimeline()

    expect(
      screen.getByText("orders.activity.events.claim.canceled")
    ).toBeTruthy()
    expect(screen.queryByText("actions.cancel")).toBeNull()
  })

  it("shows a claim's returned items as items to return and its additional items as items to send", () => {
    mocks.returns = [
      {
        id: "return_1",
        claim_id: "claim_1",
        created_at: "2024-01-01T00:00:00.000Z",
        items: [{ id: "ri_1", item_id: "item_1", quantity: 2 }],
      },
    ]
    mocks.claims = [
      {
        id: "claim_1",
        order_id: "order_1",
        return_id: "return_1",
        created_at: "2024-01-01T00:00:00.000Z",
        additional_items: [{ id: "ci_1", item_id: "item_2", quantity: 1 }],
      },
    ]

    renderTimeline()

    expect(
      screen.getByText("orders.activity.events.claim.itemsInbound:2")
    ).toBeTruthy()
    expect(
      screen.getByText("orders.activity.events.claim.itemsOutbound:1")
    ).toBeTruthy()
  })

  it("shows an exchange's returned items as items to return and its additional items as items to send", () => {
    mocks.returns = [
      {
        id: "return_1",
        exchange_id: "exchange_1",
        created_at: "2024-01-01T00:00:00.000Z",
        items: [{ id: "ri_1", item_id: "item_1", quantity: 2 }],
      },
    ]
    mocks.exchanges = [
      {
        id: "exchange_1",
        order_id: "order_1",
        return_id: "return_1",
        created_at: "2024-01-01T00:00:00.000Z",
        additional_items: [{ id: "ei_1", item_id: "item_2", quantity: 1 }],
      },
    ]

    renderTimeline()

    expect(
      screen.getByText("orders.activity.events.exchange.itemsInbound:2")
    ).toBeTruthy()
    expect(
      screen.getByText("orders.activity.events.exchange.itemsOutbound:1")
    ).toBeTruthy()
  })
})
